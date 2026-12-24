use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DebtItem {
    pub id: String,
    pub owner_id: String,
    pub name: String,
    pub category: String,
    pub principal_original: f64,
    pub principal_remaining: f64,
    pub monthly_payment: f64,
    pub annual_interest_rate: f64,
    #[serde(default = "default_interest_type")]
    pub interest_type: String,
    #[serde(default)]
    pub admin_fee_monthly: f64,
    #[serde(default)]
    pub tenor_months: u32,
    #[serde(default)]
    pub tenor_start_date: String,
    #[serde(default)]
    pub tenor_end_date: String,
    pub due_day: u8,
    pub notes: String,
    pub status: String,
    #[serde(default = "default_payment_priority")]
    pub payment_priority: String,
    #[serde(default)]
    pub deferred_reason: String,
}

fn default_interest_type() -> String {
    "efektif".to_string()
}

fn default_payment_priority() -> String {
    "utama".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PaymentRecord {
    pub id: String,
    pub owner_id: String,
    pub debt_id: String,
    pub debt_name: String,
    pub period_key: String,
    pub amount_paid: f64,
    pub extra_amount: f64,
    pub paid_date: String,
    #[serde(default)]
    pub note: String,
    #[serde(default)]
    pub wallet_id: String,
    #[serde(default)]
    pub linked_tx_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WalletItem {
    pub id: String,
    pub owner_id: String,
    pub name: String,
    #[serde(rename = "type")]
    pub wallet_type: String,
    pub balance: f64,
    pub account_hint: String,
    pub is_default: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransactionRecord {
    pub id: String,
    pub owner_id: String,
    #[serde(rename = "type")]
    pub tx_type: String,
    pub amount: f64,
    pub category: String,
    pub wallet_id: String,
    pub wallet_name: String,
    pub target_wallet_id: String,
    pub description: String,
    pub raw_input: String,
    pub tx_date: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserSettings {
    #[serde(default)]
    pub emergency_fund_goal: f64,
    #[serde(default)]
    pub emergency_fund_current: f64,
    #[serde(default)]
    pub additional_income_day: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncSnapshot {
    pub schema_version: String,
    pub exported_at: String,
    pub source: String,
    #[serde(default)]
    pub settings: Option<UserSettings>,
    pub debts: Vec<DebtItem>,
    #[serde(default)]
    pub payments: Vec<PaymentRecord>,
    pub wallets: Vec<WalletItem>,
    pub transactions: Vec<TransactionRecord>,
}

/// Menghitung total saldo seluruh dompet (bank + e-wallet + cash).
pub fn total_liquid_balance(wallets: &[WalletItem]) -> f64 {
    wallets.iter().map(|w| w.balance).sum()
}

/// Menghitung total sisa pokok seluruh hutang aktif.
pub fn total_active_debt(debts: &[DebtItem]) -> f64 {
    debts
        .iter()
        .filter(|d| d.status == "aktif" && d.principal_remaining > 0.0)
        .map(|d| d.principal_remaining)
        .sum()
}

/// Simulasi pelunasan bulanan menggunakan metode avalanche/snowball, mendukung bunga efektif & flat serta biaya admin bulanan.
pub fn simulate_months_to_free(debts: &[DebtItem], extra_monthly: f64, strategy: &str) -> (u32, f64) {
    struct State {
        balance: f64,
        original: f64,
        min_payment: f64,
        monthly_rate: f64,
        is_flat: bool,
        admin_fee: f64,
    }

    let mut items: Vec<State> = debts
        .iter()
        .filter(|d| d.status == "aktif" && d.principal_remaining > 0.0)
        .map(|d| State {
            balance: d.principal_remaining,
            original: d.principal_original.max(d.principal_remaining),
            min_payment: d.monthly_payment.max(1.0),
            monthly_rate: (d.annual_interest_rate.max(0.0) / 100.0) / 12.0,
            is_flat: d.interest_type == "flat",
            admin_fee: d.admin_fee_monthly.max(0.0),
        })
        .collect();

    if items.is_empty() {
        return (0, 0.0);
    }

    let mut total_interest = 0.0;
    let mut months: u32 = 0;

    while items.iter().any(|it| it.balance > 0.5) && months < 600 {
        months += 1;
        let mut freed = 0.0;

        for it in &mut items {
            if it.balance <= 0.5 {
                freed += it.min_payment;
                continue;
            }
            let raw_interest = if it.is_flat {
                (it.original * it.monthly_rate).min(it.min_payment * 0.95)
            } else {
                it.balance * it.monthly_rate
            };
            let monthly_cost = raw_interest + it.admin_fee;
            it.balance += monthly_cost;
            total_interest += monthly_cost;
            let pay = it.balance.min(it.min_payment);
            it.balance -= pay;
            if it.balance <= 0.5 {
                it.balance = 0.0;
            }
        }

        let mut extra_pool = extra_monthly.max(0.0) + freed;
        let mut indices: Vec<usize> = (0..items.len())
            .filter(|&i| items[i].balance > 0.5)
            .collect();

        if strategy == "snowball" {
            indices.sort_by(|&a, &b| items[a].balance.total_cmp(&items[b].balance));
        } else {
            indices.sort_by(|&a, &b| items[b].monthly_rate.total_cmp(&items[a].monthly_rate));
        }

        for idx in indices {
            if extra_pool <= 0.5 {
                break;
            }
            let pay = items[idx].balance.min(extra_pool);
            items[idx].balance -= pay;
            extra_pool -= pay;
        }
    }

    (months, total_interest.round())
}

/// Parser sederhana Bahasa Indonesia untuk mencatat pengeluaran/pemasukan dari chat CLI/standalone.
pub fn detect_chat_intent(input: &str) -> (&'static str, Option<u64>) {
    let lower = input.to_lowercase();
    let is_income = ["gajian", "gaji", "dapat", "terima", "bonus", "masuk", "thr"]
        .iter()
        .any(|k| lower.contains(k));
    let kind = if is_income { "pemasukan" } else { "pengeluaran" };

    let tokens: Vec<&str> = lower.split_whitespace().collect();
    let mut best_amount: Option<u64> = None;

    for token in tokens {
        let clean = token.trim_matches(|c: char| !c.is_alphanumeric() && c != '.' && c != ',');
        let (num_str, mult) = if let Some(s) = clean.strip_suffix("ribu") {
            (s, 1_000u64)
        } else if let Some(s) = clean.strip_suffix("rb") {
            (s, 1_000u64)
        } else if let Some(s) = clean.strip_suffix('k') {
            (s, 1_000u64)
        } else if let Some(s) = clean.strip_suffix("juta") {
            (s, 1_000_000u64)
        } else if let Some(s) = clean.strip_suffix("jt") {
            (s, 1_000_000u64)
        } else {
            (clean, 1u64)
        };

        if let Ok(val) = num_str.replace('.', "").replace(',', ".").parse::<f64>() {
            let amt = (val * mult as f64).round() as u64;
            if amt >= 100 && best_amount.map_or(true, |b| amt > b) {
                best_amount = Some(amt);
            }
        }
    }

    (kind, best_amount)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn flat_interest_and_admin_fee_increase_total_interest() {
        let base = DebtItem {
            id: "d1".into(),
            owner_id: "u1".into(),
            name: "KTA".into(),
            category: "pinjaman".into(),
            principal_original: 12_000_000.0,
            principal_remaining: 12_000_000.0,
            monthly_payment: 1_200_000.0,
            annual_interest_rate: 12.0,
            interest_type: "flat".into(),
            admin_fee_monthly: 25_000.0,
            tenor_months: 12,
            tenor_start_date: "".into(),
            tenor_end_date: "".into(),
            due_day: 10,
            notes: "".into(),
            status: "aktif".into(),
            payment_priority: "utama".into(),
            deferred_reason: "".into(),
        };
        let (_, flat_cost) = simulate_months_to_free(&[base.clone()], 0.0, "avalanche");
        let efektif = DebtItem { interest_type: "efektif".into(), admin_fee_monthly: 0.0, ..base };
        let (_, eff_cost) = simulate_months_to_free(&[efektif], 0.0, "avalanche");
        assert!(flat_cost > eff_cost);
    }
}
