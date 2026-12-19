//! Read model: all balances are calculated from the ledger (see the schema views).

use std::collections::HashMap;

use sqlx::{sqlite::SqliteRow, Row, SqlitePool};

use crate::contracts::*;

use crate::domain::{
    Channel, ComponentType, InterestType, LoanGroup, LoanType, SavingsAccountType,
    TransactionDirection, TransactionStatus,
};

macro_rules! try_column {
    ($row:expr, $column:literal, $ty:ty) => {
        $row.try_get::<$ty, _>($column)
            .map_err(|error| error.to_string())?
    };
    ($row:expr, $column:literal) => {
        $row.try_get($column).map_err(|error| error.to_string())?
    };
}

/// Buku Kas order: by date, then save order, except that a transaction placed in
/// `transaction_positions` comes right after its anchor transaction.
const LEDGER_ORDER: &str = "t.business_date,
    COALESCE(
        (
            SELECT a.rowid
            FROM transaction_positions p
            JOIN transactions a ON a.company_id = p.company_id AND a.id = p.after_transaction_id
            WHERE p.company_id = t.company_id AND p.transaction_id = t.id
        ),
        t.rowid
    ),
    EXISTS (
        SELECT 1 FROM transaction_positions p
        WHERE p.company_id = t.company_id AND p.transaction_id = t.id
    ),
    t.rowid";

const TRANSACTION_COLUMNS: &str = "t.id,
    t.business_date,
    t.created_at,
    t.member_name,
    COALESCE(
        (SELECT m.member_number FROM members m WHERE m.id = t.member_id),
        ''
    ) AS member_number,
    t.channel,
    t.description,
    COALESCE(t.reversed_transaction_id, '') AS reversed_transaction_id,
    t.direction,
    t.amount,
    t.reversed_transaction_id IS NOT NULL AS is_reversal,
    (
        t.reversed_transaction_id IS NOT NULL
        OR EXISTS (
            SELECT 1
            FROM transactions r
            WHERE r.company_id = t.company_id AND r.reversed_transaction_id = t.id
        )
    ) AS excluded,
    EXISTS (
        SELECT 1
        FROM transactions r
        WHERE r.company_id = t.company_id AND r.reversed_transaction_id = t.id
    ) AS reversed,
    COALESCE(
        (
            SELECT g.group_id
            FROM transaction_groups g
            WHERE g.company_id = t.company_id AND g.transaction_id = t.id
        ),
        ''
    ) AS group_id";

/// Derived status: reversed transactions are marked as reversed.
fn transaction_dto(
    row: &SqliteRow,
    components: &mut HashMap<String, Vec<ComponentDto>>,
) -> Result<TransactionDto, String> {
    let id: String = try_column!(row, "id");
    let reversed: bool = try_column!(row, "reversed");

    Ok(TransactionDto {
        components: components.remove(&id).unwrap_or_default(),
        id,
        business_date: try_column!(row, "business_date"),
        created_at: try_column!(row, "created_at"),
        member_name: try_column!(row, "member_name"),
        member_number: try_column!(row, "member_number"),
        channel: Channel::try_from(try_column!(row, "channel", String).as_str())?,
        description: try_column!(row, "description"),
        reversed_transaction_id: try_column!(row, "reversed_transaction_id"),
        direction: TransactionDirection::try_from(try_column!(row, "direction", String).as_str())?,
        amount: try_column!(row, "amount"),
        status: if reversed {
            TransactionStatus::Reversed
        } else {
            TransactionStatus::Posted
        },
        is_reversal: try_column!(row, "is_reversal"),
        group_id: try_column!(row, "group_id"),
    })
}

/// Components for a set of transactions fetched in a single query.
async fn components_for(
    company_id: &str,
    filter_sql: &str,
    binds: &[&str],
    pool: &SqlitePool,
) -> Result<HashMap<String, Vec<ComponentDto>>, String> {
    let sql = format!(
        "SELECT
             c.transaction_id,
             c.component_type,
             c.label,
             c.amount,
             COALESCE(c.loan_id, '') loan_id,
             COALESCE(a.account_type, '') account_type
         FROM transaction_components c
         JOIN transactions t ON t.company_id = c.company_id AND t.id = c.transaction_id
         LEFT JOIN savings_accounts a
             ON a.company_id = c.company_id
            AND a.id = c.savings_account_id
         WHERE c.company_id = ? AND {filter_sql}
         ORDER BY c.id"
    );

    let mut query = sqlx::query(&sql).bind(company_id);

    for value in binds {
        query = query.bind(*value);
    }

    let mut map: HashMap<String, Vec<ComponentDto>> = HashMap::new();

    for row in query
        .fetch_all(pool)
        .await
        .map_err(|error| error.to_string())?
    {
        let transaction_id: String = try_column!(row, "transaction_id");

        map.entry(transaction_id).or_default().push(ComponentDto {
            component_type: try_column!(row, "component_type"),
            label: try_column!(row, "label"),
            amount: try_column!(row, "amount"),
            loan_id: try_column!(row, "loan_id"),
            account_type: try_column!(row, "account_type"),
        });
    }

    Ok(map)
}

/// The given transactions with their components, in ledger order.
pub(crate) async fn transactions_by_ids(
    company_id: &str,
    ids: &[String],
    pool: &SqlitePool,
) -> Result<Vec<TransactionDto>, String> {
    if ids.is_empty() {
        return Ok(Vec::new());
    }

    let filter = format!("t.id IN ({})", vec!["?"; ids.len()].join(", "));

    let sql = format!(
        "SELECT {TRANSACTION_COLUMNS}
         FROM transactions t
         WHERE t.company_id = ? AND {filter}
         ORDER BY {LEDGER_ORDER}"
    );

    let mut query = sqlx::query(&sql).bind(company_id);

    for id in ids {
        query = query.bind(id);
    }

    let rows = query
        .fetch_all(pool)
        .await
        .map_err(|error| error.to_string())?;

    let binds: Vec<&str> = ids.iter().map(String::as_str).collect();
    let mut components = components_for(company_id, &filter, &binds, pool).await?;

    rows.iter()
        .map(|row| transaction_dto(row, &mut components))
        .collect()
}

async fn snapshot(company_id: &str, pool: &SqlitePool) -> Result<AppSnapshot, String> {
    let member_rows = sqlx::query(
        "SELECT
             m.id,
             COALESCE(m.member_number, '') member_number,
             m.name,
             m.joined_at,
             COALESCE(
                 SUM(CASE WHEN b.account_type = ? THEN b.balance ELSE 0 END), 0
             ) principal_savings
         FROM members m
         LEFT JOIN savings_balances b ON b.company_id = m.company_id AND b.member_id = m.id
         WHERE m.company_id = ?
         GROUP BY m.id
         ORDER BY m.name",
    )
    .bind(SavingsAccountType::Principal.as_str())
    .bind(company_id)
    .fetch_all(pool)
    .await
    .map_err(|error| error.to_string())?;

    let members = member_rows
        .into_iter()
        .map(|row| -> Result<MemberDto, String> {
            Ok(MemberDto {
                id: try_column!(row, "id"),
                member_number: try_column!(row, "member_number"),
                name: try_column!(row, "name"),
                joined_at: try_column!(row, "joined_at"),
                principal_savings: try_column!(row, "principal_savings"),
            })
        })
        .collect::<Result<Vec<_>, _>>()?;

    let savings_balances = sqlx::query(
        "SELECT member_id, account_type, balance
         FROM savings_balances
         WHERE company_id = ? AND member_id IS NOT NULL AND account_type IN (?, ?)
         ORDER BY member_id, account_type",
    )
    .bind(company_id)
    .bind(SavingsAccountType::Mandatory.as_str())
    .bind(SavingsAccountType::Voluntary.as_str())
    .fetch_all(pool)
    .await
    .map_err(|error| error.to_string())?
    .into_iter()
    .map(|row| -> Result<SavingsBalanceDto, String> {
        Ok(SavingsBalanceDto {
            member_id: try_column!(row, "member_id"),
            account_type: SavingsAccountType::try_from(
                try_column!(row, "account_type", String).as_str(),
            )?,
            balance: try_column!(row, "balance"),
        })
    })
    .collect::<Result<Vec<_>, _>>()?;

    let non_member_savers = sqlx::query(
        "SELECT b.savings_account_id id, b.holder_name name, b.balance
         FROM savings_balances b
         JOIN savings_accounts sa ON sa.id = b.savings_account_id
         WHERE b.company_id = ? AND b.member_id IS NULL
         ORDER BY sa.rowid",
    )
    .bind(company_id)
    .fetch_all(pool)
    .await
    .map_err(|error| error.to_string())?
    .into_iter()
    .map(|row| -> Result<NonMemberSaverDto, String> {
        Ok(NonMemberSaverDto {
            id: try_column!(row, "id"),
            name: try_column!(row, "name"),
            balance: try_column!(row, "balance"),
        })
    })
    .collect::<Result<Vec<_>, _>>()?;

    // A loan whose disbursement (or opening balance) was deleted never happened:
    // leave it out instead of showing it as paid off. A member's loans show the
    // member's name, not the spelling of each imported sheet row.
    let loans = sqlx::query(
        "SELECT
             l.id,
             l.loan_group,
             COALESCE(l.member_id, '') member_id,
             COALESCE(
                 (
                     SELECT m.name
                     FROM members m
                     WHERE m.company_id = l.company_id AND m.id = l.member_id
                 ),
                 l.member_name
             ) member_name,
             l.plafond,
             b.balance,
             l.rate_annual,
             l.tenor,
             l.interest_type,
             l.loan_type,
             l.realization_date,
             l.due_date,
             l.guarantee,
             COALESCE(l.recommender, '') recommender,
             l.principal_installment
         FROM loans l
         JOIN loan_balances b ON b.company_id = l.company_id AND b.loan_id = l.id
         WHERE l.company_id = ?
           AND EXISTS (
               SELECT 1
               FROM effective_components c
               WHERE c.company_id = l.company_id
                 AND c.loan_id = l.id
                 AND c.component_type IN ('LOAN_OPENING', 'LOAN_DISBURSEMENT')
           )
         ORDER BY l.id",
    )
    .bind(company_id)
    .fetch_all(pool)
    .await
    .map_err(|error| error.to_string())?
    .into_iter()
    .map(|row| -> Result<LoanDto, String> {
        Ok(LoanDto {
            id: try_column!(row, "id"),
            loan_group: LoanGroup::try_from(try_column!(row, "loan_group", String).as_str())?,
            member_id: try_column!(row, "member_id"),
            member_name: try_column!(row, "member_name"),
            plafond: try_column!(row, "plafond"),
            balance: try_column!(row, "balance"),
            rate: try_column!(row, "rate_annual"),
            tenor: try_column!(row, "tenor"),
            interest_type: InterestType::try_from(
                try_column!(row, "interest_type", String).as_str(),
            )?,
            loan_type: try_column!(row, "loan_type", Option<String>)
                .map(|value| LoanType::try_from(value.as_str()))
                .transpose()?,
            realization_date: try_column!(row, "realization_date"),
            due_date: try_column!(row, "due_date"),
            guarantee: try_column!(row, "guarantee"),
            recommender: try_column!(row, "recommender"),
            principal_installment: try_column!(row, "principal_installment"),
        })
    })
    .collect::<Result<Vec<_>, _>>()?;

    let transaction_rows = sqlx::query(&format!(
        "SELECT {TRANSACTION_COLUMNS}
         FROM transactions t
         WHERE t.company_id = ?
         ORDER BY t.business_date DESC, t.created_at DESC, t.id DESC
         LIMIT 120"
    ))
    .bind(company_id)
    .fetch_all(pool)
    .await
    .map_err(|error| error.to_string())?;

    let ids: Vec<String> = transaction_rows
        .iter()
        .map(|row| row.try_get("id").map_err(|error| error.to_string()))
        .collect::<Result<_, _>>()?;

    let placeholders = vec!["?"; ids.len().max(1)].join(", ");

    let id_refs: Vec<&str> = if ids.is_empty() {
        vec![""]
    } else {
        ids.iter().map(String::as_str).collect()
    };

    let mut components = components_for(
        company_id,
        &format!("t.id IN ({placeholders})"),
        &id_refs,
        pool,
    )
    .await?;

    let transactions = transaction_rows
        .iter()
        .map(|row| transaction_dto(row, &mut components))
        .collect::<Result<Vec<_>, _>>()?;

    let cash: i64 = sqlx::query_scalar(
        "SELECT COALESCE(SUM(CASE direction WHEN ? THEN amount ELSE -amount END), 0)
         FROM effective_transactions
         WHERE company_id = ? AND channel = ?",
    )
    .bind(TransactionDirection::In.as_str())
    .bind(company_id)
    .bind(Channel::Cash.as_str())
    .fetch_one(pool)
    .await
    .map_err(|error| error.to_string())?;

    let savings: i64 = sqlx::query_scalar(
        "SELECT COALESCE(SUM(balance), 0)
         FROM savings_balances
         WHERE company_id = ?",
    )
    .bind(company_id)
    .fetch_one(pool)
    .await
    .map_err(|error| error.to_string())?;

    let loan_portfolio: i64 = sqlx::query_scalar(
        "SELECT COALESCE(SUM(b.balance), 0)
         FROM loan_balances b
         JOIN loans l ON l.company_id = b.company_id AND l.id = b.loan_id
         WHERE b.company_id = ? AND b.balance > 0",
    )
    .bind(company_id)
    .fetch_one(pool)
    .await
    .map_err(|error| error.to_string())?;

    let member_count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM members WHERE company_id = ?")
        .bind(company_id)
        .fetch_one(pool)
        .await
        .map_err(|error| error.to_string())?;

    Ok(AppSnapshot {
        members,
        savings_balances,
        non_member_savers,
        loans,
        transactions,
        totals: TotalsDto {
            cash,
            savings,
            loan_portfolio,
            members: member_count,
        },
    })
}

pub(crate) async fn get_app_snapshot(
    company_id: &str,
    pool: &SqlitePool,
) -> Result<AppSnapshot, String> {
    snapshot(company_id, pool).await
}

/// Cash ledger by channel for one year, with running balances matching the daily
/// cash ledger. Reversed transactions and their reversals remain visible but
/// do not affect balances.
pub(crate) async fn get_cash_book(
    company_id: &str,
    year: i32,
    channel: &str,
    pool: &SqlitePool,
) -> Result<CashBookDto, String> {
    let channel = Channel::try_from(channel)?;
    let year_start = format!("{year:04}-01-01");
    let next_year_start = format!("{:04}-01-01", year + 1);

    let opening_balance: i64 = sqlx::query_scalar(
        "SELECT COALESCE(SUM(CASE direction WHEN ? THEN amount ELSE -amount END), 0)
         FROM effective_transactions
         WHERE company_id = ? AND channel = ? AND business_date < ?",
    )
    .bind(TransactionDirection::In.as_str())
    .bind(company_id)
    .bind(channel.as_str())
    .bind(&year_start)
    .fetch_one(pool)
    .await
    .map_err(|error| error.to_string())?;

    // Buku Kas also lists Kas Buku Tabungan movements; they never change Saldo Kas.
    let listed_channel = if channel == Channel::Cash {
        Channel::SavingsBook
    } else {
        channel
    };

    let filter = "t.channel IN (?, ?) AND t.business_date >= ? AND t.business_date < ?";

    let rows = sqlx::query(&format!(
        "SELECT {TRANSACTION_COLUMNS}
         FROM transactions t
         WHERE t.company_id = ? AND {filter}
         ORDER BY {LEDGER_ORDER}"
    ))
    .bind(company_id)
    .bind(channel.as_str())
    .bind(listed_channel.as_str())
    .bind(&year_start)
    .bind(&next_year_start)
    .fetch_all(pool)
    .await
    .map_err(|error| error.to_string())?;

    let mut components = components_for(
        company_id,
        filter,
        &[
            channel.as_str(),
            listed_channel.as_str(),
            &year_start,
            &next_year_start,
        ],
        pool,
    )
    .await?;

    // Kas Buku Tabungan (bank savings book): only its opening balance, as on the
    // sheet's opening row. Its later balance can't be derived from Buku Kas, since
    // money also reaches the bank from outside it (e.g. salary deductions).
    let savings_book_opening_balance: Option<i64> = sqlx::query_scalar(
        "SELECT SUM(amount)
         FROM effective_components
         WHERE company_id = ? AND component_type = ? AND business_date = ?",
    )
    .bind(company_id)
    .bind(ComponentType::SavingsBookOpening.as_str())
    .bind(&year_start)
    .fetch_one(pool)
    .await
    .map_err(|error| error.to_string())?;

    let savings_book_moves: HashMap<String, (i64, i64)> =
        sqlx::query_as::<_, (String, i64, i64)>(&format!(
            "SELECT
                 c.transaction_id,
                 SUM(CASE WHEN c.component_type IN (?, ?, ?, ?) THEN c.amount ELSE 0 END),
                 SUM(CASE WHEN c.component_type IN (?, ?, ?) THEN c.amount ELSE 0 END)
             FROM transaction_components c
             JOIN transactions t ON t.company_id = c.company_id AND t.id = c.transaction_id
             WHERE c.company_id = ? AND {filter}
             GROUP BY c.transaction_id"
        ))
        .bind(ComponentType::CashTopUpFromSavingsBook.as_str())
        .bind(ComponentType::SavingsBookOut.as_str())
        .bind(ComponentType::SavingsBookInterestTax.as_str())
        .bind(ComponentType::SavingsBookAdminFee.as_str())
        .bind(ComponentType::TransferToSavingsBook.as_str())
        .bind(ComponentType::SavingsBookIn.as_str())
        .bind(ComponentType::SavingsBookInterest.as_str())
        .bind(company_id)
        .bind(channel.as_str())
        .bind(listed_channel.as_str())
        .bind(&year_start)
        .bind(&next_year_start)
        .fetch_all(pool)
        .await
        .map_err(|error| error.to_string())?
        .into_iter()
        .map(|(id, out, into)| (id, (out, into)))
        .collect();

    // How much of a Bayar Kas Bon pays each bon (Piutang Lainnya).
    let mut bon_payments: HashMap<String, Vec<BonPaymentDto>> = HashMap::new();

    for (transaction_id, bon_key, amount) in sqlx::query_as::<_, (String, String, i64)>(&format!(
        "SELECT p.transaction_id, p.bon_key, p.amount
         FROM cash_bond_payments p
         JOIN transactions t ON t.company_id = p.company_id AND t.id = p.transaction_id
         WHERE p.company_id = ? AND {filter}
         ORDER BY p.rowid"
    ))
    .bind(company_id)
    .bind(channel.as_str())
    .bind(listed_channel.as_str())
    .bind(&year_start)
    .bind(&next_year_start)
    .fetch_all(pool)
    .await
    .map_err(|error| error.to_string())?
    {
        bon_payments
            .entry(transaction_id)
            .or_default()
            .push(BonPaymentDto { bon_key, amount });
    }

    let (mut balance, mut total_in, mut total_out) = (opening_balance, 0_i64, 0_i64);
    let mut cash_rows = Vec::with_capacity(rows.len());

    for row in &rows {
        let excluded: bool = try_column!(row, "excluded");
        let transaction = transaction_dto(row, &mut components)?;

        if !excluded && transaction.channel == channel {
            if transaction.direction == TransactionDirection::In {
                balance += transaction.amount;
                total_in += transaction.amount;
            } else {
                balance -= transaction.amount;
                total_out += transaction.amount;
            }
        }

        let (savings_book_out, savings_book_in) = savings_book_moves
            .get(&transaction.id)
            .copied()
            .unwrap_or_default();

        let bon_payments = bon_payments.remove(&transaction.id).unwrap_or_default();

        cash_rows.push(CashBookRowDto {
            transaction,
            balance,
            savings_book_out,
            savings_book_in,
            bon_payments,
        });
    }

    Ok(CashBookDto {
        channel,
        year,
        opening_balance,
        total_in,
        total_out,
        closing_balance: balance,
        savings_book_opening_balance,
        rows: cash_rows,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shows_kas_buku_tabungan_opening_balance_for_its_year() {
        tauri::async_runtime::block_on(async {
            let pool = crate::database::memory_pool().await;

            sqlx::query(
                "INSERT INTO transactions (
                     id, company_id, business_date, member_name,
                     channel, description, direction, amount
                 )
                 VALUES (
                     'opening', 'default', '2026-01-01', '-', ?,
                     'Saldo awal', ?, 10000
                 )",
            )
            .bind(Channel::NonCash.as_str())
            .bind(TransactionDirection::In.as_str())
            .execute(&pool)
            .await
            .unwrap();

            sqlx::query(
                "INSERT INTO transaction_components (
                     company_id, transaction_id, component_type, label, amount
                 )
                 VALUES ('default', 'opening', ?, 'Saldo', 10000)",
            )
            .bind(ComponentType::SavingsBookOpening.as_str())
            .execute(&pool)
            .await
            .unwrap();

            let book = get_cash_book("default", 2026, Channel::Cash.as_str(), &pool)
                .await
                .unwrap();

            assert_eq!(book.savings_book_opening_balance, Some(10_000));
            assert!(book.rows.is_empty());

            for (id, direction, component) in [
                (
                    "from-bank",
                    TransactionDirection::In.as_str(),
                    ComponentType::CashTopUpFromSavingsBook.as_str(),
                ),
                (
                    "other-source",
                    TransactionDirection::In.as_str(),
                    ComponentType::CashTopUp.as_str(),
                ),
                (
                    "to-bank",
                    TransactionDirection::Out.as_str(),
                    ComponentType::TransferToSavingsBook.as_str(),
                ),
            ] {
                sqlx::query(
                    "INSERT INTO transactions (
                         id, company_id, business_date, member_name,
                         channel, description, direction, amount
                     )
                     VALUES (
                         ?, 'default', '2026-02-01', '-', ?, ?, ?, 500
                     )",
                )
                .bind(id)
                .bind(Channel::Cash.as_str())
                .bind(id)
                .bind(direction)
                .execute(&pool)
                .await
                .unwrap();

                sqlx::query(
                    "INSERT INTO transaction_components (
                         company_id, transaction_id, component_type, label, amount
                     )
                     VALUES ('default', ?, ?, ?, 500)",
                )
                .bind(id)
                .bind(component)
                .bind(component)
                .execute(&pool)
                .await
                .unwrap();
            }

            let book = get_cash_book("default", 2026, Channel::Cash.as_str(), &pool)
                .await
                .unwrap();

            let moves: Vec<_> = book
                .rows
                .iter()
                .map(|row| {
                    (
                        row.transaction.id.as_str(),
                        row.savings_book_out,
                        row.savings_book_in,
                    )
                })
                .collect();

            assert_eq!(
                moves,
                vec![
                    ("from-bank", 500, 0),
                    ("other-source", 0, 0),
                    ("to-bank", 0, 500)
                ]
            );

            for year in [2025, 2027] {
                let other = get_cash_book("default", year, Channel::Cash.as_str(), &pool)
                    .await
                    .unwrap();

                assert_eq!(other.savings_book_opening_balance, None);
            }
        });
    }

    #[test]
    fn cash_book_only_lists_kas_transactions() {
        tauri::async_runtime::block_on(async {
            let pool = crate::database::memory_pool().await;

            for (id, channel) in [
                ("savings", Channel::NonCash.as_str()),
                ("cash", Channel::Cash.as_str()),
                ("opening", Channel::NonCash.as_str()),
            ] {
                sqlx::query(
                    "INSERT INTO transactions (
                         id, company_id, business_date, member_name,
                         channel, description, direction, amount
                     )
                     VALUES (
                         ?, 'default', '2026-09-01', '-', ?,
                         'Existing import', ?, 1000
                     )",
                )
                .bind(id)
                .bind(channel)
                .bind(TransactionDirection::In.as_str())
                .execute(&pool)
                .await
                .unwrap();
            }

            let book = get_cash_book("default", 2026, Channel::Cash.as_str(), &pool)
                .await
                .unwrap();

            assert_eq!(book.rows.len(), 1);
            assert_eq!(book.rows[0].transaction.id, "cash");

            let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM transactions")
                .fetch_one(&pool)
                .await
                .unwrap();

            assert_eq!(count, 3);
        });
    }
}
