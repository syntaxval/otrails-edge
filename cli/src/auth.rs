use std::fs;
use std::path::PathBuf;

use anyhow::{bail, Context, Result};
use reqwest::blocking::Client;
use serde::{Deserialize, Serialize};

pub const DEFAULT_SERVER_URL: &str = "https://otrails-edge.pages.dev";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CliConfig {
    pub url: String,
    pub token: String,
    #[serde(default)]
    pub username: Option<String>,
}

#[derive(Debug, Deserialize)]
struct MeResponse {
    user: Option<MeUser>,
}

#[derive(Debug, Deserialize)]
struct MeUser {
    username: String,
}

pub fn config_path() -> Result<PathBuf> {
    let base = dirs::config_dir().context("could not determine user config directory")?;
    Ok(base.join("otrails-edge").join("config.json"))
}

pub fn save_config(cfg: &CliConfig) -> Result<PathBuf> {
    let path = config_path()?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::write(&path, serde_json::to_vec_pretty(cfg)?)?;

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&path, fs::Permissions::from_mode(0o600));
    }

    Ok(path)
}

pub fn load_config() -> Result<CliConfig> {
    let path = config_path()?;
    let bytes = fs::read(&path).with_context(|| {
        format!(
            "not authenticated (could not read {}) — run `otrails-edge auth` first",
            path.display()
        )
    })?;
    let cfg: CliConfig = serde_json::from_slice(&bytes)?;
    Ok(cfg)
}

/// Verifies a PAT against `<url>/api/auth/me` and saves credentials locally.
pub fn login_with_pat(raw_url: &str, token: &str) -> Result<(String, PathBuf)> {
    let url = raw_url.trim_end_matches('/').to_string();
    let token = token.trim();
    if token.is_empty() {
        bail!("token cannot be empty");
    }

    let client = Client::new();
    let res = client
        .get(format!("{url}/api/auth/me"))
        .bearer_auth(token)
        .send()
        .with_context(|| format!("failed to reach {url}/api/auth/me"))?;

    if !res.status().is_success() {
        bail!("server returned HTTP {}", res.status());
    }

    let me: MeResponse = res.json().context("unexpected response from /api/auth/me")?;
    let Some(user) = me.user else {
        bail!("token was rejected — check that your PAT is valid and D1 is bound");
    };

    let path = save_config(&CliConfig {
        url,
        token: token.to_string(),
        username: Some(user.username.clone()),
    })?;

    Ok((user.username, path))
}
