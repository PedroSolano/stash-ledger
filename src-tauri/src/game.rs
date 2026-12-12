//! Qual Path of Exile está aberto: o 1 e o 2 usam a mesma classe de janela (POEWindowClass) e os
//! mesmos nomes de executável (PathOfExile*.exe). O que os separa é o título da janela
//! ("Path of Exile 2") e a pasta de instalação (...\Path of Exile 2\...).
//!
//! Uma thread olha as janelas a cada 2 s (FindWindowEx pela classe: custo desprezível) e avisa a
//! interface quando o jogo muda. Nada é lido da memória ou da tela do jogo.

#![cfg_attr(not(windows), allow(dead_code))]

use serde_json::json;
use std::sync::atomic::{AtomicU8, Ordering};
use tauri::{AppHandle, Emitter};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Game {
    Poe1,
    Poe2,
}

impl Game {
    /// Jogo pedido pela interface; qualquer coisa que não seja "poe2" é o PoE 1.
    pub fn parse(s: Option<&str>) -> Game {
        if s == Some("poe2") { Game::Poe2 } else { Game::Poe1 }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Game::Poe1 => "poe1",
            Game::Poe2 => "poe2",
        }
    }
}

/// Decide o jogo pelo título da janela e pelo caminho do executável (qualquer um dos dois basta).
pub fn classify(title: &str, exe: &str) -> Game {
    let exe = exe.replace('/', "\\").to_ascii_lowercase();
    if title.trim() == "Path of Exile 2" || exe.contains("\\path of exile 2\\") {
        Game::Poe2
    } else {
        Game::Poe1
    }
}

/// Jogo de uma janela (None se ela não for do Path of Exile).
pub fn game_of(hwnd: isize) -> Option<Game> {
    platform::game_of(hwnd)
}

/// Último jogo visto (0 = nenhum ainda, 1 = PoE 1, 2 = PoE 2).
static LAST: AtomicU8 = AtomicU8::new(0);

/// Último jogo visto desde que o app abriu (a interface pergunta ao terminar de carregar, já que
/// o aviso pode ter saído antes de ela estar ouvindo).
pub fn last_seen() -> Option<Game> {
    match LAST.load(Ordering::Relaxed) {
        1 => Some(Game::Poe1),
        2 => Some(Game::Poe2),
        _ => None,
    }
}

/// Avisa a janela principal ("game-detected") sempre que o jogo aberto muda.
pub fn watch(app: AppHandle) {
    std::thread::spawn(move || {
        loop {
            if let Some(g) = platform::running() {
                if last_seen() != Some(g) {
                    LAST.store(if g == Game::Poe2 { 2 } else { 1 }, Ordering::Relaxed);
                    let _ = app.emit_to("main", "game-detected", json!({ "game": g.as_str() }));
                }
            }
            std::thread::sleep(std::time::Duration::from_secs(2));
        }
    });
}

#[cfg(not(windows))]
mod platform {
    use super::Game;
    pub fn game_of(_hwnd: isize) -> Option<Game> {
        None
    }
    pub fn running() -> Option<Game> {
        None
    }
}

#[cfg(windows)]
mod platform {
    use super::{classify, Game};
    use std::ptr::null_mut;
    use windows_sys::Win32::Foundation::{CloseHandle, HWND};
    use windows_sys::Win32::System::Threading::{OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        FindWindowExW, GetForegroundWindow, GetWindowTextW, GetWindowThreadProcessId, IsWindowVisible,
    };

    fn wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    fn title(hwnd: HWND) -> String {
        let mut buf = [0u16; 128];
        let n = unsafe { GetWindowTextW(hwnd, buf.as_mut_ptr(), buf.len() as i32) };
        String::from_utf16_lossy(&buf[..n.max(0) as usize])
    }

    fn exe(hwnd: HWND) -> String {
        let mut pid = 0u32;
        unsafe { GetWindowThreadProcessId(hwnd, &mut pid) };
        if pid == 0 {
            return String::new();
        }
        let h = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid) };
        if h.is_null() {
            return String::new();
        }
        let mut buf = [0u16; 512];
        let mut len = buf.len() as u32;
        let ok = unsafe { QueryFullProcessImageNameW(h, 0, buf.as_mut_ptr(), &mut len) };
        unsafe { CloseHandle(h) };
        if ok == 0 {
            return String::new();
        }
        String::from_utf16_lossy(&buf[..len as usize])
    }

    pub fn game_of(hwnd: isize) -> Option<Game> {
        let h = hwnd as HWND;
        if !crate::hotkeys::is_game_window(h) {
            return None;
        }
        let t = title(h);
        // O título já resolve quase sempre; o caminho só é lido se ele não disser nada.
        if t.trim() == "Path of Exile 2" {
            return Some(Game::Poe2);
        }
        Some(classify(&t, &exe(h)))
    }

    /// O jogo em primeiro plano; senão, a primeira janela de jogo visível.
    pub fn running() -> Option<Game> {
        let fg = unsafe { GetForegroundWindow() } as isize;
        if let Some(g) = game_of(fg) {
            return Some(g);
        }
        let class = wide("POEWindowClass");
        let mut after: HWND = null_mut();
        loop {
            after = unsafe { FindWindowExW(null_mut(), after, class.as_ptr(), std::ptr::null()) };
            if after.is_null() {
                return None;
            }
            if unsafe { IsWindowVisible(after) } != 0 {
                if let Some(g) = game_of(after as isize) {
                    return Some(g);
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tells_the_games_apart() {
        let steam1 = r"D:\SteamLibrary\steamapps\common\Path of Exile\PathOfExileSteam.exe";
        let steam2 = r"D:\SteamLibrary\steamapps\common\Path of Exile 2\PathOfExileSteam.exe";
        let ggg2 = r"C:\Program Files (x86)\Grinding Gear Games\Path of Exile 2\PathOfExile_x64.exe";
        assert_eq!(classify("Path of Exile", steam1), Game::Poe1);
        assert_eq!(classify("Path of Exile 2", ""), Game::Poe2);
        assert_eq!(classify("", steam2), Game::Poe2);
        assert_eq!(classify("Path of Exile", ggg2), Game::Poe2);
        assert_eq!(classify("Path of Exile", ""), Game::Poe1);
    }
}
