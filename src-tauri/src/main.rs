// Empêche l'ouverture d'une console Windows en version compilée.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    elen_sheets_lib::run();
}
