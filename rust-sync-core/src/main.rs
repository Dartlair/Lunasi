use lunasi_sync_core::{
    detect_chat_intent, simulate_months_to_free, total_active_debt, total_liquid_balance,
    SyncSnapshot,
};
use std::env;
use std::fs;

fn main() {
    let args: Vec<String> = env::args().collect();
    if args.len() >= 2 && args[1] == "chat" {
        let msg = args[2..].join(" ");
        let (kind, amount) = detect_chat_intent(&msg);
        println!("Input   : {}", msg);
        println!("Jenis   : {}", kind);
        println!("Nominal : {:?}", amount);
        return;
    }

    let path = args.get(1).map(|s| s.as_str()).unwrap_or("lunasi-sync.json");
    match fs::read_to_string(path) {
        Ok(content) => match serde_json::from_str::<SyncSnapshot>(&content) {
            Ok(snap) => {
                let total_debt = total_active_debt(&snap.debts);
                let total_wallet = total_liquid_balance(&snap.wallets);
                let (months, interest) = simulate_months_to_free(&snap.debts, 1_500_000.0, "avalanche");
                println!("Lunasi Sync Snapshot ({})", snap.exported_at);
                println!("Total Saldo Dompet : Rp {:.0}", total_wallet);
                println!("Total Sisa Hutang  : Rp {:.0}", total_debt);
                println!("Estimasi Lunas     : {} bulan (bunga Rp {:.0})", months, interest);
            }
            Err(err) => eprintln!("Format JSON tidak valid: {}", err),
        },
        Err(_) => {
            println!("Penggunaan:");
            println!("  cargo run -- <file-ekspor-lunasi.json>");
            println!("  cargo run -- chat \"aku baru beli makanan seharga 50ribu\"");
        }
    }
}
