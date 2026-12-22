use std::io::{Read, Write};
use std::net::TcpListener;
use std::time::{Duration, Instant};
use tauri::{LogicalSize, Size};
use tauri_plugin_notification::NotificationExt;

#[tauri::command]
fn send_desktop_notification(app: tauri::AppHandle, title: String, body: String) -> Result<(), String> {
    app.notification()
        .builder()
        .title(&title)
        .body(&body)
        .show()
        .map_err(|e| format!("Notification Windows impossible : {e}"))
}

#[tauri::command]
fn set_desktop_widget_mode(window: tauri::WebviewWindow, compact: bool) -> Result<(), String> {
    if compact {
        window
            .set_min_size(Some(Size::Logical(LogicalSize::new(320.0, 230.0))))
            .map_err(|e| e.to_string())?;
        window
            .set_size(Size::Logical(LogicalSize::new(360.0, 275.0)))
            .map_err(|e| e.to_string())?;
        window
            .set_always_on_top(true)
            .map_err(|e| e.to_string())?;
    } else {
        window
            .set_always_on_top(false)
            .map_err(|e| e.to_string())?;
        window
            .set_min_size(Some(Size::Logical(LogicalSize::new(960.0, 640.0))))
            .map_err(|e| e.to_string())?;
        window
            .set_size(Size::Logical(LogicalSize::new(1280.0, 800.0)))
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
async fn desktop_google_login() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || -> Result<String, String> {
        let listener = TcpListener::bind("127.0.0.1:0")
            .map_err(|e| format!("Impossible d'ouvrir le port local : {e}"))?;
        let port = listener
            .local_addr()
            .map_err(|e| format!("Port local introuvable : {e}"))?
            .port();
        listener
            .set_nonblocking(true)
            .map_err(|e| format!("Configuration socket impossible : {e}"))?;

        let auth_url = format!("https://app.ferm-eo.cv/?desktop_port={port}");

        #[cfg(target_os = "windows")]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x08000000;
            std::process::Command::new("cmd")
                .args(["/C", "start", "", &auth_url])
                .creation_flags(CREATE_NO_WINDOW)
                .spawn()
                .map_err(|e| format!("Impossible d'ouvrir le navigateur : {e}"))?;
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = std::process::Command::new("xdg-open").arg(&auth_url).spawn();
        }

        let deadline = Instant::now() + Duration::from_secs(180);

        while Instant::now() < deadline {
            match listener.accept() {
                Ok((mut stream, _)) => {
                    let _ = stream.set_nonblocking(false);
                    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
                    let mut buf = vec![0u8; 16384];
                    let n = stream.read(&mut buf).unwrap_or(0);
                    let req = String::from_utf8_lossy(&buf[..n]);
                    let first_line = req.lines().next().unwrap_or("");
                    let target = first_line.split_whitespace().nth(1).unwrap_or("");

                    if let Some(idx) = target.find("payload=") {
                        let raw_val = &target[idx + 8..];
                        let payload = raw_val.split('&').next().unwrap_or("").to_string();

                        let html = "<!doctype html><html lang=\"fr\"><head><meta charset=\"utf-8\"><title>Connexion réussie — Ferméo</title></head><body style=\"margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#122213;color:#F3EDE4;font-family:system-ui,-apple-system,sans-serif;\"><div style=\"text-align:center;padding:36px;max-width:420px;border-radius:20px;background:#182C19;border:1px solid #2C4D2E;\"><div style=\"font-size:40px;color:#56E048;margin-bottom:10px;\">&#10003;</div><h1 style=\"margin:0 0 10px;font-size:22px;\">Connexion réussie</h1><p style=\"margin:0;color:#B4C5B5;font-size:14.5px;line-height:1.5;\">Votre session a été transmise à l’application Windows Ferméo. Vous pouvez fermer cet onglet.</p></div><script>setTimeout(function(){window.close();},1600);</script></body></html>";
                        let response = format!(
                            "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                            html.len(),
                            html
                        );
                        let _ = stream.write_all(response.as_bytes());
                        let _ = stream.flush();

                        if !payload.is_empty() {
                            return Ok(payload);
                        }
                    } else {
                        let resp = "HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n";
                        let _ = stream.write_all(resp.as_bytes());
                    }
                }
                Err(ref e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                    std::thread::sleep(Duration::from_millis(120));
                }
                Err(e) => return Err(format!("Erreur réseau locale : {e}")),
            }
        }

        Err("Délai dépassé : validez la connexion Google dans votre navigateur.".to_string())
    })
    .await
    .map_err(|e| format!("Erreur interne : {e}"))?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_sql::Builder::default().build())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_notification::init())
        .invoke_handler(tauri::generate_handler![
            desktop_google_login,
            send_desktop_notification,
            set_desktop_widget_mode
        ])
        .run(tauri::generate_context!())
        .expect("Erreur lors du démarrage de Ferméo Desktop");
}
