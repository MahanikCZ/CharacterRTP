// Na Windows v release verzi neotevírat vedle aplikace černé okno konzole.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    character_rtp_lib::run()
}
