//! Application use cases for loans.

use sqlx::{SqliteConnection, SqlitePool};

use super::ledger::{date_period, scheduled_installment_of};
use super::posting::{append, audit, loan_balance, Component, Entry};
use super::read_model::get_app_snapshot;
use super::savings::{member_name, trimmed_or};

use crate::{
    contracts::{AppSnapshot, CreateLoanInput, LoanPreview, PreviewLoanInput},
    domain::{
        add_months, calculate_loan, calculate_rate_amount, timestamp_id, validate_business_date,
        AuditAction, AuditEntityType, Channel, ComponentType, Guarantee, InterestType, LoanGroup,
        LoanType, ParameterKey, TransactionDirection,
    },
};

/// 1.0 -> "1", 1.5 -> "1,5".
fn format_rate(value: f64) -> String {
    let text = format!("{value:.2}");
    let text = text.trim_end_matches('0').trim_end_matches('.');
    text.replace('.', ",")
}

/// 2500000 -> "2.500.000", as in provision fee descriptions in the daily cash ledger.
pub(super) fn format_thousands(value: i64) -> String {
    let digits = value.abs().to_string();
    let mut out = String::new();

    for (index, ch) in digits.chars().enumerate() {
        if index > 0 && (digits.len() - index) % 3 == 0 {
            out.push('.');
        }

        out.push(ch);
    }

    if value < 0 {
        format!("-{out}")
    } else {
        out
    }
}

pub(super) async fn parameter(
    db: &mut SqliteConnection,
    company_id: &str,
    key: ParameterKey,
    on_date: &str,
) -> Result<f64, String> {
    sqlx::query_scalar(
        "SELECT value
         FROM parameters
         WHERE company_id = ? AND parameter_key = ? AND effective_date <= ?
         ORDER BY effective_date DESC
         LIMIT 1",
    )
    .bind(company_id)
    .bind(key.as_str())
    .bind(on_date)
    .fetch_optional(&mut *db)
    .await
    .map_err(|error| error.to_string())?
    .ok_or_else(|| format!("Parameter {} belum diatur.", key.as_str()))
}

/// Annual interest rate as a fraction: the one typed on the form (in percent),
/// otherwise the Bunga parameter.
async fn annual_rate(
    db: &mut SqliteConnection,
    company_id: &str,
    typed_percent: Option<f64>,
) -> Result<f64, String> {
    let rate = match typed_percent {
        Some(percent) => percent / 100.0,
        None => parameter(db, company_id, ParameterKey::LoanAnnualRate, "9999-12-31").await?,
    };

    if !rate.is_finite() || !(0.0..=1.0).contains(&rate) {
        return Err("Bunga pinjaman harus antara 0% dan 100% per tahun.".into());
    }

    Ok(rate)
}

pub(crate) async fn preview_loan(
    input: PreviewLoanInput,
    company_id: &str,
    pool: &SqlitePool,
) -> Result<LoanPreview, String> {
    if input.plafond <= 0 || input.tenor <= 0 {
        return Err("Plafond dan tenor harus lebih dari nol.".into());
    }

    InterestType::try_from(input.interest_type.as_str())?;
    let mut db = pool.acquire().await.map_err(|error| error.to_string())?;
    let annual_rate = annual_rate(&mut db, company_id, input.annual_rate).await?;

    let provision_rate = parameter(
        &mut db,
        company_id,
        ParameterKey::LoanProvisionRate,
        "9999-12-31",
    )
    .await?;

    let calculation = calculate_loan(input.plafond, input.tenor, annual_rate, provision_rate)?;

    Ok(LoanPreview {
        principal_installment: calculation.principal_installment,
        first_interest: calculation.first_interest,
        provision: calculation.provision,
        first_total: calculation.first_total,
        annual_rate: calculation.annual_rate,
    })
}

/// Angsuran pokok of `business_date`'s month on an old loan that the month has not paid
/// yet. The sheet records it as an ordinary Setoran apart from "Pelunasan Pinjaman
/// Lama", so a suplesi's Provisi is not charged on it.
async fn unpaid_installment_of_month(
    db: &mut SqliteConnection,
    company_id: &str,
    loan_id: &str,
    balance: i64,
    business_date: &str,
) -> Result<i64, String> {
    let Some(period) = date_period(business_date) else {
        return Ok(0);
    };

    let row: (i64, f64, i64, String, Option<String>, String, Option<i64>) = sqlx::query_as(
        "SELECT plafond, rate_annual, tenor, interest_type, loan_type, due_date,
                principal_installment
         FROM loans
         WHERE company_id = ? AND id = ?",
    )
    .bind(company_id)
    .bind(loan_id)
    .fetch_one(&mut *db)
    .await
    .map_err(|error| error.to_string())?;

    let (plafond, rate, tenor, interest_type, loan_type, due_date, typed_principal) = row;
    let interest_type = InterestType::try_from(interest_type.as_str())?;

    let loan_type = loan_type
        .map(|value| LoanType::try_from(value.as_str()))
        .transpose()?;

    let (paid, disbursed): (i64, i64) = sqlx::query_as(
        "SELECT
           COALESCE(SUM(CASE WHEN component_type = 'LOAN_PRINCIPAL' THEN amount ELSE 0 END), 0),
           COALESCE(SUM(CASE WHEN component_type = 'LOAN_DISBURSEMENT' THEN amount ELSE 0 END), 0)
         FROM effective_components
         WHERE company_id = ? AND loan_id = ? AND substr(business_date, 1, 7) = ?",
    )
    .bind(company_id)
    .bind(loan_id)
    .bind(&period)
    .fetch_one(&mut *db)
    .await
    .map_err(|error| error.to_string())?;

    let (scheduled, _) = scheduled_installment_of(
        typed_principal,
        plafond,
        tenor,
        rate,
        interest_type,
        loan_type,
        date_period(&due_date).as_deref(),
        &period,
        balance + paid - disbursed,
    );

    Ok((scheduled - paid).clamp(0, balance.max(0)))
}

/// A loan is recorded when it is realised, as in PINJAMAN BULANAN: the principal outflow
/// and provision fee inflow are written as two rows, as in the daily cash ledger.
/// A suplesi also pays off the member's old loans, as a third row "Pelunasan Pinjaman
/// Lama", and its provision is charged on the new money only: plafond minus the old
/// loans' principal, less this month's installment and without interest, as in the sheet.
pub(crate) async fn create_loan(
    input: CreateLoanInput,
    company_id: &str,
    pool: &SqlitePool,
) -> Result<AppSnapshot, String> {
    if input.plafond <= 0 || input.tenor <= 0 {
        return Err("Data pinjaman tidak valid.".into());
    }

    if input
        .provision
        .is_some_and(|provision| provision < 0 || provision > input.plafond)
    {
        return Err("Provisi harus antara nol dan plafond pinjaman.".into());
    }

    if input
        .principal_installment
        .is_some_and(|principal| principal < 0 || principal > input.plafond)
    {
        return Err("Angsuran pokok harus antara nol dan plafond pinjaman.".into());
    }

    let loan_group = LoanGroup::try_from(input.loan_group.as_str())?;
    let loan_type = LoanType::try_from(input.loan_type.as_str())?;

    let guarantee = match input.guarantee.trim() {
        "" => "",
        value => Guarantee::try_from(value)?.as_str(),
    };

    let interest_type = InterestType::try_from(input.interest_type.as_str())?;
    let disbursement = input.disbursement;
    let channel = Channel::try_from(disbursement.channel.as_str())?;
    validate_business_date(&disbursement.business_date)?;
    let mut db = pool.begin().await.map_err(|error| error.to_string())?;

    let (member_id, borrower_name) = match loan_group {
        LoanGroup::Member => (
            Some(input.member_id.as_str()),
            member_name(&mut db, company_id, &input.member_id).await?,
        ),
        LoanGroup::NonMember => {
            let name = input.borrower_name.trim();

            if name.is_empty() {
                return Err("Nama peminjam wajib diisi.".into());
            }

            (None, name.to_string())
        }
    };

    let mut payoff_components = Vec::new();
    let mut payoff_total = 0_i64;
    let mut provision_paid_off = 0_i64;

    if !input.payoffs.is_empty() && loan_group != LoanGroup::Member {
        return Err("Pelunasan pinjaman lama hanya untuk Anggota.".into());
    }

    for (index, payoff) in input.payoffs.iter().enumerate() {
        let loan_id = payoff.loan_id.trim();

        if input.payoffs[..index]
            .iter()
            .any(|other| other.loan_id.trim() == loan_id)
        {
            return Err("Pinjaman yang sama tercantum dua kali.".into());
        }

        if payoff.interest < 0 {
            return Err("Komponen pembayaran tidak boleh negatif.".into());
        }

        let belongs: Option<String> = sqlx::query_scalar(
            "SELECT id
             FROM loans
             WHERE company_id = ? AND id = ? AND member_id = ?",
        )
        .bind(company_id)
        .bind(loan_id)
        .bind(&input.member_id)
        .fetch_optional(&mut *db)
        .await
        .map_err(|error| error.to_string())?;

        if belongs.is_none() {
            return Err("Pinjaman lama tidak ditemukan untuk anggota ini.".into());
        }

        let balance = loan_balance(&mut db, company_id, loan_id).await?;

        if balance <= 0 || payoff.principal != balance {
            return Err("Pelunasan pinjaman lama harus sebesar sisa pokoknya.".into());
        }

        let month_installment = unpaid_installment_of_month(
            &mut db,
            company_id,
            loan_id,
            balance,
            &disbursement.business_date,
        )
        .await?;

        provision_paid_off += payoff.principal - month_installment;

        payoff_components.push(
            Component::new(
                ComponentType::LoanPrincipal,
                "Pelunasan pokok",
                payoff.principal,
            )
            .for_loan(loan_id),
        );

        if payoff.interest > 0 {
            payoff_components.push(
                Component::new(
                    ComponentType::LoanInterest,
                    "Bunga pinjaman",
                    payoff.interest,
                )
                .for_loan(loan_id),
            );
        }

        payoff_total = payoff_total
            .checked_add(payoff.principal)
            .and_then(|total| total.checked_add(payoff.interest))
            .ok_or("Total pelunasan pinjaman lama terlalu besar.")?;
    }

    let is_top_up = !payoff_components.is_empty();

    // The new loan must cover the payoff (and below, its provision).
    if payoff_total > input.plafond {
        return Err(
            "Pelunasan pinjaman lama dan provisi tidak boleh melebihi plafond pinjaman.".into(),
        );
    }

    let provision_base = input.plafond - payoff_total;
    let rate_percent = annual_rate(&mut db, company_id, input.annual_rate).await? * 100.0;

    let provision_rate = parameter(
        &mut db,
        company_id,
        ParameterKey::LoanProvisionRate,
        &disbursement.business_date,
    )
    .await?;

    let rate_base = (input.plafond - provision_paid_off).max(0);
    let rate_provision = calculate_rate_amount(rate_base, provision_rate)?;
    let provision = input.provision.unwrap_or(rate_provision);

    if is_top_up && provision > provision_base {
        return Err(
            "Pelunasan pinjaman lama dan provisi tidak boleh melebihi plafond pinjaman.".into(),
        );
    }

    let due_date = add_months(&disbursement.business_date, input.tenor)?;

    // Stored only where it differs from plafond / tenor rounded up to
    // thousands, so the loan keeps following that rule otherwise.
    let computed_installment =
        calculate_loan(input.plafond, input.tenor, 0.0, 0.0)?.principal_installment;
    let principal_installment = input
        .principal_installment
        .filter(|principal| loan_type != LoanType::Temporary && *principal != computed_installment);

    let id = timestamp_id("LOAN");

    sqlx::query(
        "INSERT INTO loans (
             id, company_id, loan_group, member_id, member_name, plafond, rate_annual, tenor,
             interest_type, loan_type, guarantee, recommender, realization_date, due_date,
             principal_installment
         )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(&id)
    .bind(company_id)
    .bind(loan_group.as_str())
    .bind(member_id)
    .bind(&borrower_name)
    .bind(input.plafond)
    .bind(rate_percent)
    .bind(input.tenor)
    .bind(interest_type.as_str())
    .bind(loan_type.as_str())
    .bind(guarantee)
    .bind(input.recommender.trim())
    .bind(&disbursement.business_date)
    .bind(&due_date)
    .bind(principal_installment)
    .execute(&mut *db)
    .await
    .map_err(|error| error.to_string())?;

    let disbursement_id = timestamp_id("DISB");

    append(
        &mut db,
        company_id,
        Entry {
            id: disbursement_id.clone(),
            business_date: &disbursement.business_date,
            member_id,
            member_name: &borrower_name,
            channel,
            description: &trimmed_or(
                &input.description,
                if is_top_up {
                    format!("Suplesi {borrower_name} Jk {} bulan", input.tenor)
                } else {
                    format!("Realisasi Pinjaman {borrower_name}")
                },
            ),
            direction: TransactionDirection::Out,
            reversed_transaction_id: None,
            components: vec![Component::new(
                ComponentType::LoanDisbursement,
                "Pencairan pokok pinjaman",
                input.plafond,
            )
            .for_loan(&id)],
        },
    )
    .await?;

    if provision > 0 {
        let provision_id = timestamp_id("PROV");

        append(
            &mut db,
            company_id,
            Entry {
                id: provision_id.clone(),
                business_date: &disbursement.business_date,
                member_id,
                member_name: &borrower_name,
                channel,
                description: &if provision == rate_provision {
                    format!(
                        "Provisi {} % x Rp. {}",
                        format_rate(provision_rate * 100.0),
                        format_thousands(rate_base)
                    )
                } else {
                    format!("Provisi pinjaman Rp. {}", format_thousands(input.plafond))
                },
                direction: TransactionDirection::In,
                reversed_transaction_id: None,
                components: vec![Component::new(
                    ComponentType::LoanProvision,
                    "Pendapatan provisi",
                    provision,
                )
                .for_loan(&id)],
            },
        )
        .await?;
    }

    if is_top_up {
        let payoff_id = timestamp_id("PAYOFF");

        append(
            &mut db,
            company_id,
            Entry {
                id: payoff_id.clone(),
                business_date: &disbursement.business_date,
                member_id,
                member_name: &borrower_name,
                channel,
                description: &format!("Pelunasan Pinjaman Lama {borrower_name}"),
                direction: TransactionDirection::In,
                reversed_transaction_id: None,
                components: payoff_components,
            },
        )
        .await?;
    }

    audit(
        &mut db,
        company_id,
        AuditEntityType::Loan,
        &id,
        AuditAction::Disbursed,
        serde_json::json!({"loanGroup": loan_group.as_str(), "memberId": member_id, "plafond": input.plafond, "tenor": input.tenor, "interestType": interest_type.as_str(), "loanType": loan_type.as_str(), "provision": provision, "principalInstallment": principal_installment, "dueDate": due_date, "channel": channel.as_str(), "payoffs": input.payoffs.iter().map(|payoff| serde_json::json!({"loanId": payoff.loan_id, "principal": payoff.principal, "interest": payoff.interest})).collect::<Vec<_>>()}),
    )
    .await?;

    db.commit().await.map_err(|error| error.to_string())?;
    get_app_snapshot(company_id, pool).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_provision_descriptions_like_the_cash_book() {
        assert_eq!(format_thousands(2_500_000), "2.500.000");
        assert_eq!(format_thousands(500), "500");
        assert_eq!(format_rate(1.0), "1");
        assert_eq!(format_rate(1.5), "1,5");
    }
}
