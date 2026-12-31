//! Elen Sheets — code natif Tauri 2.
//!
//! Commandes exposées au frontend (via `window.__TAURI__.core.invoke`) :
//! - `app_version` : version de l'application.
//! - `read_local_file` : lecture sûre d'un classeur local (.xlsx, .csv, .elen).
//! - `write_local_file` : écriture sûre d'un classeur ou document (.xlsx, .csv, .elen, .pdf).
//!
//! La sélection des fichiers passe par le plugin officiel `dialog` (dialogue natif).
//! Les notifications passent par le plugin officiel `notification`.
//! La synchronisation serveur utilise `fetch` HTTPS depuis le WebView (CSP `connect-src`).

use std::fs;
use std::path::{Path, PathBuf};

/// Taille maximale acceptée pour un fichier (60 Mo).
const MAX_FILE_SIZE: u64 = 60 * 1024 * 1024;

const READ_EXTENSIONS: [&str; 3] = ["xlsx", "csv", "elen"];
const WRITE_EXTENSIONS: [&str; 4] = ["xlsx", "csv", "elen", "pdf"];

/// Vérifie l'extension d'un chemin et renvoie une erreur lisible sinon.
fn check_extension(path: &str, allowed: &[&str]) -> Result<PathBuf, String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err("Chemin de fichier vide.".to_string());
    }
    let p = PathBuf::from(trimmed);
    let ext = p
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();
    if !allowed.iter().any(|a| *a == ext) {
        let list = allowed.join(", ");
        return Err(format!(
            "Type de fichier non autorisé. Extensions acceptées : {list}."
        ));
    }
    if p.file_name().is_none() {
        return Err("Nom de fichier invalide.".to_string());
    }
    Ok(p)
}

/// Vérifie qu'un chemin lisible désigne bien un fichier ordinaire.
fn check_readable_file(path: &Path) -> Result<u64, String> {
    let meta = fs::metadata(path).map_err(|e| format!("Fichier inaccessible : {e}"))?;
    if !meta.is_file() {
        return Err("Le chemin ne désigne pas un fichier.".to_string());
    }
    if meta.len() > MAX_FILE_SIZE {
        return Err("Fichier trop volumineux (60 Mo maximum).".to_string());
    }
    Ok(meta.len())
}

/// Version de l'application, issue de Cargo.toml.
#[tauri::command]
fn app_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

/// Lit un classeur local choisi par l'utilisateur.
#[tauri::command]
fn read_local_file(path: String) -> Result<Vec<u8>, String> {
    let p = check_extension(&path, &READ_EXTENSIONS)?;
    check_readable_file(&p)?;
    fs::read(&p).map_err(|e| format!("Lecture impossible : {e}"))
}

/// Écrit un fichier à l'emplacement choisi par l'utilisateur.
/// Le dossier parent doit déjà exister : le dialogue natif le garantit.
#[tauri::command]
fn write_local_file(path: String, data: Vec<u8>) -> Result<(), String> {
    let p = check_extension(&path, &WRITE_EXTENSIONS)?;
    if data.len() as u64 > MAX_FILE_SIZE {
        return Err("Fichier trop volumineux (60 Mo maximum).".to_string());
    }
    if let Some(parent) = p.parent() {
        if !parent.as_os_str().is_empty() && !parent.is_dir() {
            return Err("Le dossier de destination n'existe pas.".to_string());
        }
    }
    fs::write(&p, &data).map_err(|e| format!("Écriture impossible : {e}"))
}

/// Point d'entrée de l'application de bureau.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .invoke_handler(tauri::generate_handler![
            app_version,
            read_local_file,
            write_local_file
        ])
        .run(tauri::generate_context!())
        .expect("Erreur au lancement d'Elen Sheets");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepte_les_extensions_de_classeur() {
        assert!(check_extension("C:/Documents/budget.xlsx", &READ_EXTENSIONS).is_ok());
        assert!(check_extension("/home/elen/notes.CSV", &READ_EXTENSIONS).is_ok());
        assert!(check_extension("/tmp/projet.elen", &READ_EXTENSIONS).is_ok());
    }

    #[test]
    fn refuse_les_autres_extensions() {
        assert!(check_extension("C:/Windows/system32/cmd.exe", &READ_EXTENSIONS).is_err());
        assert!(check_extension("/etc/passwd", &READ_EXTENSIONS).is_err());
        assert!(check_extension("script.sh", &WRITE_EXTENSIONS).is_err());
    }

    #[test]
    fn refuse_un_chemin_vide() {
        assert!(check_extension("   ", &READ_EXTENSIONS).is_err());
    }

    #[test]
    fn accepte_les_exports_pdf_en_ecriture() {
        assert!(check_extension("rapport.pdf", &WRITE_EXTENSIONS).is_ok());
        assert!(check_extension("rapport.xlsx", &WRITE_EXTENSIONS).is_ok());
        assert!(check_extension("budget.elen", &WRITE_EXTENSIONS).is_ok());
    }

    #[test]
    fn version_non_vide() {
        assert!(!app_version().is_empty());
    }
}
