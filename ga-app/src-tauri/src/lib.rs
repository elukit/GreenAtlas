use std::process::Command;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter};
use tauri_plugin_updater::UpdaterExt;

/// Open an external http(s) URL in the user's default system browser.
///
/// The packaged desktop app bundles the same pages as the website, so the
/// "Download" navigation entry and its GitHub Releases links must leave the
/// WebView and open in the OS browser instead of navigating the app itself.
#[tauri::command]
fn open_external(url: String) -> Result<(), String> {
    let target = url.trim();

    if !(target.starts_with("https://") || target.starts_with("http://")) {
        return Err("Only http(s) URLs can be opened in the system browser.".to_string());
    }

    // Reject characters that could be interpreted by a shell on any platform.
    if target.len() > 2048
        || target.chars().any(|c| {
            c.is_whitespace()
                || c.is_control()
                || matches!(
                    c,
                    '"' | '\'' | '&' | '|' | '<' | '>' | '^' | '`' | '\\' | '%' | '!'
                )
        })
    {
        return Err("URL contains unsupported characters.".to_string());
    }

    #[cfg(target_os = "windows")]
    let spawned = {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        Command::new("cmd")
            .args(["/C", "start", "", target])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
    };

    #[cfg(target_os = "macos")]
    let spawned = Command::new("open").arg(target).spawn();

    #[cfg(all(unix, not(target_os = "macos")))]
    let spawned = Command::new("xdg-open").arg(target).spawn();

    spawned
        .map(|_| ())
        .map_err(|error| format!("Unable to open the system browser: {error}"))
}

/* ---------- self-update ---------- */

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateStatus {
    configured: bool,
    available: bool,
    current_version: String,
    version: Option<String>,
    notes: Option<String>,
    published_at: Option<String>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateProgress {
    phase: &'static str,
    downloaded: u64,
    total: Option<u64>,
    percent: Option<f64>,
}

/// True only when a minisign public key is configured for the updater. Without
/// a key no update is ever downloaded or executed.
fn updater_configured(app: &AppHandle) -> bool {
    app.config()
        .plugins
        .0
        .get("updater")
        .and_then(|value| value.get("pubkey"))
        .and_then(|value| value.as_str())
        .map(|key| !key.trim().is_empty())
        .unwrap_or(false)
}

/// Ask the signed update feed whether a newer release exists. This never
/// downloads anything; the user starts the download from the update bar.
#[tauri::command]
async fn app_update_status(app: AppHandle) -> Result<UpdateStatus, String> {
    let current_version = app.package_info().version.to_string();

    if !updater_configured(&app) {
        return Ok(UpdateStatus {
            configured: false,
            available: false,
            current_version,
            version: None,
            notes: None,
            published_at: None,
        });
    }

    let updater = app.updater().map_err(|error| error.to_string())?;
    let update = updater.check().await.map_err(|error| error.to_string())?;

    Ok(match update {
        Some(update) => UpdateStatus {
            configured: true,
            available: true,
            current_version: update.current_version.clone(),
            version: Some(update.version.clone()),
            notes: update.body.clone(),
            published_at: update.date.map(|date| date.to_string()),
        },
        None => UpdateStatus {
            configured: true,
            available: false,
            current_version,
            version: None,
            notes: None,
            published_at: None,
        },
    })
}

/// Download, signature-verify and install the pending update, then relaunch.
/// Progress is streamed to the WebView as `smvdu:update-progress` events.
#[tauri::command]
async fn app_update_install(app: AppHandle) -> Result<(), String> {
    if !updater_configured(&app) {
        return Err(
            "In-app updates are not configured for this build. Download the latest installer from the releases page."
                .to_string(),
        );
    }

    let updater = app.updater().map_err(|error| error.to_string())?;
    let update = updater
        .check()
        .await
        .map_err(|error| error.to_string())?
        .ok_or_else(|| "SMVDU Green Atlas is already up to date.".to_string())?;

    let progress_app = app.clone();
    let mut downloaded: u64 = 0;
    let mut last_emit: u64 = 0;

    update
        .download_and_install(
            move |chunk_len, total| {
                downloaded += chunk_len as u64;
                if downloaded - last_emit >= 65_536 || Some(downloaded) == total {
                    last_emit = downloaded;
                    let percent = total
                        .filter(|total| *total > 0)
                        .map(|total| (downloaded as f64 / total as f64 * 100.0).min(100.0));
                    let _ = progress_app.emit(
                        "smvdu:update-progress",
                        UpdateProgress {
                            phase: "downloading",
                            downloaded,
                            total,
                            percent,
                        },
                    );
                }
            },
            {
                let install_app = app.clone();
                move || {
                    let _ = install_app.emit(
                        "smvdu:update-progress",
                        UpdateProgress {
                            phase: "installing",
                            downloaded: 0,
                            total: None,
                            percent: Some(100.0),
                        },
                    );
                }
            },
        )
        .await
        .map_err(|error| error.to_string())?;

    let _ = app.emit(
        "smvdu:update-progress",
        UpdateProgress {
            phase: "relaunching",
            downloaded: 0,
            total: None,
            percent: Some(100.0),
        },
    );

    // Give the WebView a moment to paint the "relaunching" notice.
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(1800));
        app.restart();
    });

    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            open_external,
            app_update_status,
            app_update_install
        ])
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}
