//! Pure cooperative business rules with no Tauri or database dependency.

use std::{
    sync::atomic::{AtomicU64, Ordering},
    time::{SystemTime, UNIX_EPOCH},
};

macro_rules! string_enum {
    ($name:ident { $($variant:ident => $value:literal),+ $(,)? }) => {
        #[derive(Clone, Copy, Debug, Eq, Hash, PartialEq)]
        pub(crate) enum $name {
            $($variant),+
        }

        impl $name {
            pub(crate) const fn as_str(self) -> &'static str {
                match self {
                    $(Self::$variant => $value),+
                }
            }
        }

        impl TryFrom<&str> for $name {
            type Error = String;

            fn try_from(value: &str) -> Result<Self, Self::Error> {
                match value {
                    $($value => Ok(Self::$variant),)+
                    _ => Err(format!("Nilai {} tidak valid: {value}", stringify!($name))),
                }
            }
        }

        impl serde::Serialize for $name {
            fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
            where
                S: serde::Serializer,
            {
                serializer.serialize_str(self.as_str())
            }
        }
    };
}

string_enum!(SavingsAccountType {
    Principal => "POKOK",
    Mandatory => "WAJIB",
    Voluntary => "MANASUKA",
});

string_enum!(SavingsMovement {
    Deposit => "Setoran",
    Withdrawal => "Penarikan",
});

// Sections of PINJAMAN BULANAN.
string_enum!(LoanGroup {
    Member => "Anggota PP BRI",
    NonMember => "Non Anggota PP BRI",
});

// Jenis Pinjaman column of PINJAMAN BULANAN.
string_enum!(LoanType {
    Monthly => "Bulanan",
    Temporary => "Sementara",
});

// PG/TN column of PINJAMAN BULANAN (left empty for most Non Anggota loans).
string_enum!(Guarantee {
    Pg => "PG",
    Tn => "TN",
});

// Spelled as in PINJAMAN BULANAN.
string_enum!(InterestType {
    Declining => "Menurun",
    Flat => "Plat",
});

string_enum!(TransactionDirection {
    In => "Masuk",
    Out => "Keluar",
});

impl TransactionDirection {
    pub(crate) const fn reversed(self) -> Self {
        match self {
            Self::In => Self::Out,
            Self::Out => Self::In,
        }
    }
}

// KAS: recorded in the daily cash ledger and changes cash balances.
// NON_KAS: excluded from the cash ledger; only changes savings/loans
// (monthly member movements and December 2025 opening balances).
string_enum!(Channel {
    Cash => "KAS",
    NonCash => "NON_KAS",
    // Kas Buku Tabungan movements that do not touch cash; listed in Buku Kas
    // under the KAS BUKU TABUNGAN columns only.
    SavingsBook => "TABUNGAN",
});

string_enum!(TransactionStatus {
    Posted => "Terposting",
    Reversed => "Dibalik",
});

string_enum!(ComponentType {
    SavingsOpening => "SAVINGS_OPENING",
    SavingsDeposit => "SAVINGS_DEPOSIT",
    SavingsWithdrawal => "SAVINGS_WITHDRAWAL",
    SavingsShu => "SAVINGS_SHU",
    LoanOpening => "LOAN_OPENING",
    LoanOpeningArrearsPrincipal => "LOAN_OPENING_ARREARS_PRINCIPAL",
    LoanOpeningPrepaidPrincipal => "LOAN_OPENING_PREPAID_PRINCIPAL",
    LoanOpeningArrearsInterest => "LOAN_OPENING_ARREARS_INTEREST",
    LoanOpeningPrepaidInterest => "LOAN_OPENING_PREPAID_INTEREST",
    LoanDisbursement => "LOAN_DISBURSEMENT",
    LoanPrincipal => "LOAN_PRINCIPAL",
    LoanInterest => "LOAN_INTEREST",
    LoanProvision => "LOAN_PROVISION",
    // A Buku Kas row with no category column filled in.
    Cash => "CASH",
    // TAMBAHAN KAS rows: extra cash from any source, or taken out of Kas Buku Tabungan.
    CashTopUp => "TAMBAHAN_KAS",
    CashTopUpFromSavingsBook => "TAMBAHAN_KAS_TABUNGAN",
    // Cash moved into Kas Buku Tabungan.
    TransferToSavingsBook => "TRANSFER_KE_TABUNGAN",
    // Kas Buku Tabungan in/out that does not touch cash (TABUNGAN channel).
    SavingsBookIn => "TABUNGAN_MASUK",
    SavingsBookOut => "TABUNGAN_KELUAR",
    // Kas Buku Tabungan categories (TABUNGAN channel): the bank's interest on
    // the savings book and what it deducts, none of which touches cash.
    SavingsBookInterest => "BUNGA_TABUNGAN",
    SavingsBookInterestTax => "PAJAK_BUNGA_TABUNGAN",
    SavingsBookAdminFee => "ADMIN_TABUNGAN",
    // Kas Buku Tabungan balance at the start of tracking (NON_KAS, outside Buku Kas).
    SavingsBookOpening => "SAVINGS_BOOK_OPENING",
    // Expense category columns of Buku Kas TAHUN 2026.
    BoardExpense => "BIAYA_PENGURUS",
    StationeryExpense => "BIAYA_ATK",
    Transport => "TRANSFORTASI",
    InterestExpense => "BIAYA_BUNGA",
    PublicRelations => "HUMAS",
    AssetMaintenance => "PEMELIHARAAN_AT",
    AnnualMeetingExpense => "BIAYA_RAT",
    OfficeRent => "SEWA_KANTOR",
    SocialFund => "DANSOS",
    Other => "LAINNYA",
    Dekopinda => "DEKOPINDA",
    Parcel => "PARCEL",
    // Neraca categories of Buku Kas: cash that moves a Neraca line instead of
    // being a Laba Rugi expense (Neraca Penyesuaian of BUKU KAS HARIAN).
    EducationFundUse => "PAKAI_DANA_PENDIDIKAN",
    PmdkFundUse => "PAKAI_DANA_PMDK",
    RatReserveUse => "PAKAI_CADANGAN_RAT",
    RetainedEarningsUse => "PAKAI_LABA_DITAHAN",
    ShuPayout => "BAGI_SHU",
    CashBond => "KAS_BON",
    CashBondRepayment => "BAYAR_KAS_BON",
    DebtReceived => "TERIMA_HUTANG",
    DebtRepayment => "CICIL_HUTANG",
    TaxPayment => "BAYAR_TITIPAN_PAJAK",
    Reversal => "REVERSAL",
});

/// Buku Kas categories: the two cash transfers, then the sheet's expense columns
/// in sheet order with their column headers.
pub(crate) const CASH_CATEGORIES: [(ComponentType, &str); 15] = [
    (ComponentType::CashTopUp, "Tambahan Kas"),
    (
        ComponentType::CashTopUpFromSavingsBook,
        "Tambahan Kas dari Tabungan",
    ),
    (ComponentType::TransferToSavingsBook, "Transfer ke Tabungan"),
    (ComponentType::BoardExpense, "Biaya Pengurus"),
    (ComponentType::StationeryExpense, "Biaya ATK"),
    (ComponentType::Transport, "Transfortasi"),
    (ComponentType::InterestExpense, "Biaya Bunga"),
    (ComponentType::PublicRelations, "Humas"),
    (ComponentType::AssetMaintenance, "Pemeliharaan AT"),
    (ComponentType::AnnualMeetingExpense, "Biaya RAT"),
    (ComponentType::OfficeRent, "Sewa Kantor"),
    (ComponentType::SocialFund, "Dansos"),
    (ComponentType::Other, "Lainnya"),
    (ComponentType::Dekopinda, "Dekopinda"),
    (ComponentType::Parcel, "Parcel"),
];

/// Buku Kas categories that move a Neraca line (a fund, a reserve, Piutang
/// Lainnya, Hutang ke KOWABRI / PP) or pay out last year's SHU: not expenses,
/// so they are not Buku Kas expense columns. Each is for one direction.
pub(crate) const BALANCE_SHEET_CATEGORIES: [(ComponentType, &str, TransactionDirection); 9] = [
    (
        ComponentType::EducationFundUse,
        "Pakai Dana Pendidikan",
        TransactionDirection::Out,
    ),
    (
        ComponentType::PmdkFundUse,
        "Pakai Dana PMDK",
        TransactionDirection::Out,
    ),
    (
        ComponentType::RatReserveUse,
        "Pakai Cadangan RAT",
        TransactionDirection::Out,
    ),
    (
        ComponentType::RetainedEarningsUse,
        "Pakai Laba Ditahan",
        TransactionDirection::Out,
    ),
    (
        ComponentType::ShuPayout,
        "Bagi SHU",
        TransactionDirection::Out,
    ),
    (
        ComponentType::CashBondRepayment,
        "Bayar Kas Bon",
        TransactionDirection::In,
    ),
    (
        ComponentType::DebtReceived,
        "Pinjaman Modal KOWABRI / PP",
        TransactionDirection::In,
    ),
    (
        ComponentType::DebtRepayment,
        "Cicil Hutang KOWABRI / PP",
        TransactionDirection::Out,
    ),
    (
        ComponentType::TaxPayment,
        "Bayar Titipan Pajak",
        TransactionDirection::Out,
    ),
];

/// Kas Buku Tabungan categories, each for one direction: the rows of the bank
/// savings book that are not transfers with Kas.
pub(crate) const SAVINGS_BOOK_CATEGORIES: [(ComponentType, &str, TransactionDirection); 3] = [
    (
        ComponentType::SavingsBookInterest,
        "Bunga tabungan",
        TransactionDirection::In,
    ),
    (
        ComponentType::SavingsBookInterestTax,
        "Pajak bunga tabungan",
        TransactionDirection::Out,
    ),
    (
        ComponentType::SavingsBookAdminFee,
        "Biaya admin tabungan",
        TransactionDirection::Out,
    ),
];

/// The Kas Buku Tabungan category of a component type with its label and the
/// direction it is for.
pub(crate) fn savings_book_category(
    component_type: ComponentType,
) -> Option<(&'static str, TransactionDirection)> {
    SAVINGS_BOOK_CATEGORIES
        .iter()
        .find(|(category, _, _)| *category == component_type)
        .map(|(_, label, direction)| (*label, *direction))
}

/// The Buku Kas category of a component type with its label, and the one
/// direction it is for (None: any direction).
pub(crate) fn cash_category(
    component_type: ComponentType,
) -> Option<(&'static str, Option<TransactionDirection>)> {
    CASH_CATEGORIES
        .iter()
        .find(|(category, _)| *category == component_type)
        .map(|(_, label)| (*label, None))
        .or_else(|| {
            BALANCE_SHEET_CATEGORIES
                .iter()
                .find(|(category, _, _)| *category == component_type)
                .map(|(_, label, direction)| (*label, Some(*direction)))
        })
}

impl ComponentType {
    pub(crate) const fn is_opening(self) -> bool {
        matches!(
            self,
            Self::SavingsOpening
                | Self::LoanOpening
                | Self::LoanOpeningArrearsPrincipal
                | Self::LoanOpeningPrepaidPrincipal
                | Self::LoanOpeningArrearsInterest
                | Self::LoanOpeningPrepaidInterest
        )
    }
}

string_enum!(ParameterKey {
    PrincipalSavings => "SAVINGS_PRINCIPAL",
    MandatorySavings => "SAVINGS_MONTHLY",
    LoanProvisionRate => "LOAN_PROVISION_RATE",
    LoanAnnualRate => "LOAN_ANNUAL_RATE",
    // Batas sisa pinjaman per peminjam; see notes/rules-and-formulas.md 1.12.
    LoanMaxOutstanding => "LOAN_MAX_OUTSTANDING",
    // Set at each RAT for the book year; see notes/rules-and-formulas.md 1.10, 2.3a.
    LoanIncentiveRate => "LOAN_INCENTIVE_RATE",
    SavingsIncentiveRate => "SAVINGS_INCENTIVE_RATE",
    // Uang duduk + uang makan per anggota in the Daftar SHU, set for each book year.
    ShuSittingAllowance => "SHU_SITTING_ALLOWANCE",
});

string_enum!(AuditEntityType {
    Transaction => "TRANSACTION",
    Member => "MEMBER",
    Loan => "LOAN",
    BalanceSheet => "BALANCE_SHEET",
    Parameter => "PARAMETER",
});

string_enum!(AuditAction {
    Posted => "POSTED",
    Created => "CREATED",
    Updated => "UPDATED",
    Disbursed => "DISBURSED",
    Reversed => "REVERSED",
});

pub(crate) struct LoanCalculation {
    pub(crate) principal_installment: i64,
    pub(crate) first_interest: i64,
    pub(crate) provision: i64,
    pub(crate) first_total: i64,
    pub(crate) annual_rate: f64,
}

/// Monthly interest is rounded up to a multiple of this many rupiah (whole
/// rupiah); principal installments are rounded up to 1.000.
pub(crate) const INTEREST_ROUNDING: i64 = 1;

/// Rounds a monthly interest amount up to [`INTEREST_ROUNDING`].
pub(crate) fn round_up_interest(value: f64) -> i64 {
    // Tolerate floating-point noise such as 52500.00000000001, as ROUNDUP does.
    round_up_amount(value).max(0)
}

/// Rounds an amount that may carry sen, such as an interest arrears that
/// keeps the sen of each month as the sheet does, up to [`INTEREST_ROUNDING`]:
/// 160.146,50 -> 160.147, -30.000,12 -> -30.000 and -0,50 -> 0.
pub(crate) fn round_up_amount(value: f64) -> i64 {
    // Tolerate floating-point noise such as 52500.00000000001, as ROUNDUP does.
    ((value / INTEREST_ROUNDING as f64 - 1e-6).ceil() as i64) * INTEREST_ROUNDING
}

/// Rounds an amount that may carry sen to a whole rupiah the way the sheet
/// shows it (Excel's `#,##0` rounds to the nearest rupiah, not up), so an
/// interest arrears of 0,40 shows as 0 and a Kewajiban of 139.601,04 as
/// 139.601, while 160.146,50 still shows as 160.147. A tie below zero goes up
/// (-0,50 -> 0), so paying a rounded-up 160.147 leaves no -1 Tunggakan.
pub(crate) fn round_shown_amount(value: f64) -> i64 {
    // Excel shows 160146.49999999994 as 160.147 (15 significant digits).
    (value + 0.5 + 1e-6).floor() as i64
}

pub(crate) fn calculate_rate_amount(amount: i64, rate: f64) -> Result<i64, String> {
    let value = amount as f64 * rate;

    if amount < 0 || rate < 0.0 || !value.is_finite() || value >= i64::MAX as f64 {
        return Err("Hasil perhitungan pinjaman terlalu besar.".into());
    }

    Ok(value.round() as i64)
}

pub(crate) fn timestamp_id(prefix: &str) -> String {
    static SEQUENCE: AtomicU64 = AtomicU64::new(0);

    let millis = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();

    let sequence = SEQUENCE.fetch_add(1, Ordering::Relaxed);
    format!("{prefix}-{millis}-{sequence}")
}

fn date_parts(value: &str) -> Result<(i64, i64, i64), String> {
    let bytes = value.as_bytes();

    if bytes.len() != 10
        || bytes[4] != b'-'
        || bytes[7] != b'-'
        || !bytes
            .iter()
            .enumerate()
            .all(|(index, byte)| index == 4 || index == 7 || byte.is_ascii_digit())
    {
        return Err("Tanggal bisnis tidak valid.".into());
    }

    let year = value[0..4]
        .parse::<i64>()
        .map_err(|_| "Tanggal bisnis tidak valid.")?;

    let month = value[5..7]
        .parse::<i64>()
        .map_err(|_| "Tanggal bisnis tidak valid.")?;

    let day = value[8..10]
        .parse::<i64>()
        .map_err(|_| "Tanggal bisnis tidak valid.")?;

    if year == 0 || !(1..=12).contains(&month) {
        return Err("Tanggal bisnis tidak valid.".into());
    }

    let leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);

    let max_day = match month {
        2 if leap => 29,
        2 => 28,
        4 | 6 | 9 | 11 => 30,
        _ => 31,
    };

    if !(1..=max_day).contains(&day) {
        return Err("Tanggal bisnis tidak valid.".into());
    }

    Ok((year, month, day))
}

pub(crate) fn validate_business_date(value: &str) -> Result<(), String> {
    date_parts(value).map(|_| ())
}

pub(crate) fn add_months(value: &str, months: i64) -> Result<String, String> {
    let (year, month, day) = date_parts(value)?;

    let absolute_month = year
        .checked_mul(12)
        .and_then(|value| value.checked_add(month - 1))
        .and_then(|value| value.checked_add(months))
        .ok_or("Tanggal jatuh tempo di luar rentang yang didukung.")?;

    let due_year = absolute_month.div_euclid(12);
    let due_month = absolute_month.rem_euclid(12) + 1;

    if !(1..=9999).contains(&due_year) {
        return Err("Tanggal jatuh tempo di luar rentang yang didukung.".into());
    }

    let leap = due_year % 4 == 0 && (due_year % 100 != 0 || due_year % 400 == 0);

    let max_day = match due_month {
        2 if leap => 29,
        2 => 28,
        4 | 6 | 9 | 11 => 30,
        _ => 31,
    };

    Ok(format!(
        "{due_year:04}-{due_month:02}-{:02}",
        day.min(max_day)
    ))
}

pub(crate) fn calculate_loan(
    plafond: i64,
    tenor: i64,
    annual_rate: f64,
    provision_rate: f64,
) -> Result<LoanCalculation, String> {
    if plafond <= 0
        || tenor <= 0
        || !annual_rate.is_finite()
        || !provision_rate.is_finite()
        || annual_rate < 0.0
        || provision_rate < 0.0
    {
        return Err("Parameter perhitungan pinjaman tidak valid.".into());
    }

    let principal_installment = ((plafond as f64 / tenor as f64) / 1000.0).ceil() as i64;

    let principal_installment = principal_installment
        .checked_mul(1000)
        .ok_or("Hasil perhitungan pinjaman terlalu besar.")?;

    let first_interest = round_up_interest(plafond as f64 * annual_rate / 12.0);
    let provision = calculate_rate_amount(plafond, provision_rate)?;

    let first_total = principal_installment
        .checked_add(first_interest)
        .ok_or("Hasil perhitungan pinjaman terlalu besar.")?;

    let annual_rate_percent = annual_rate * 100.0;

    if !annual_rate_percent.is_finite() {
        return Err("Hasil perhitungan pinjaman terlalu besar.".into());
    }

    Ok(LoanCalculation {
        principal_installment,
        first_interest,
        provision,
        first_total,
        annual_rate: annual_rate_percent,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_and_advances_business_dates() {
        assert_eq!(add_months("2026-01-31", 1).unwrap(), "2026-02-28");
        assert_eq!(add_months("2024-01-31", 1).unwrap(), "2024-02-29");
        assert!(validate_business_date("2026-02-29").is_err());
        assert!(validate_business_date("2026-9-13").is_err());
        assert!(validate_business_date("not-a-date").is_err());
    }

    #[test]
    fn rounds_amounts_with_sen_up() {
        assert_eq!(round_up_amount(-30_000.12 + 190_146.62), 160_147);
        assert_eq!(round_up_amount(-30_000.12), -30_000);
        assert_eq!(round_up_amount(160_146.5 - 160_147.0), 0);
        assert_eq!(round_up_amount(52_500.000_000_01), 52_500);
        assert_eq!(round_up_interest(-0.5), 0);
    }

    #[test]
    fn rounds_shown_amounts_to_nearest_rupiah() {
        assert_eq!(round_shown_amount(-30_000.12 + 190_146.62), 160_147);
        assert_eq!(round_shown_amount(160_146.499_999_999_94), 160_147);
        assert_eq!(round_shown_amount(-30_000.12), -30_000);
        assert_eq!(round_shown_amount(160_146.5 - 160_147.0), 0);
        assert_eq!(round_shown_amount(52_500.000_000_01), 52_500);
        // Sen left in Tunggakan bunga show as 0, as in the sheet, not as 1.
        assert_eq!(round_shown_amount(0.399_999_999_994), 0);
        assert_eq!(round_shown_amount(-0.32), 0);
        assert_eq!(round_shown_amount(139_601.04), 139_601);
        assert_eq!(round_shown_amount(-643_084.22), -643_084);
    }

    #[test]
    fn calculates_parameterized_loan_preview() {
        let preview = calculate_loan(10_000_000, 24, 0.24, 0.01).unwrap();
        assert_eq!(preview.principal_installment, 417_000);
        assert_eq!(preview.first_interest, 200_000);
        assert_eq!(preview.provision, 100_000);
        assert_eq!(preview.first_total, 617_000);
        assert_eq!(preview.annual_rate, 24.0);
    }
}
