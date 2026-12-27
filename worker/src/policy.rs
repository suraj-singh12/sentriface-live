//! Destination policy. The worker connects only to an RTSP address that is an
//! IP literal inside the ranges the host allows. Host names are refused, so no
//! DNS lookup ever happens. The prototype default is loopback only.

use std::net::IpAddr;
use url::Url;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Scope {
    Loopback,
    /// Loopback, RFC 1918, link-local and IPv6 unique-local. For later hardware trials.
    Private,
}

impl Scope {
    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "loopback" => Some(Scope::Loopback),
            "private" => Some(Scope::Private),
            _ => None,
        }
    }
}

pub fn allowed_ip(ip: IpAddr, scope: Scope) -> bool {
    if ip.is_loopback() {
        return true;
    }
    if scope == Scope::Loopback {
        return false;
    }
    match ip {
        IpAddr::V4(v4) => v4.is_private() || v4.is_link_local(),
        IpAddr::V6(v6) => (v6.segments()[0] & 0xfe00) == 0xfc00 || (v6.segments()[0] & 0xffc0) == 0xfe80,
    }
}

/// Validate a camera URL. Credentials must never be embedded in it.
pub fn validate(raw: &str, scope: Scope) -> Result<(Url, IpAddr, u16), &'static str> {
    if raw.len() > 512 {
        return Err("url_too_long");
    }
    let url = Url::parse(raw).map_err(|_| "url_invalid")?;
    if url.scheme() != "rtsp" {
        return Err("scheme_not_rtsp");
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err("credentials_in_url");
    }
    let host = url.host_str().ok_or("host_missing")?;
    let ip: IpAddr = host.trim_start_matches('[').trim_end_matches(']').parse().map_err(|_| "host_not_ip_literal")?;
    if !allowed_ip(ip, scope) {
        return Err("destination_not_allowed");
    }
    Ok((url.clone(), ip, url.port().unwrap_or(554)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn loopback_scope_refuses_lan_and_internet() {
        assert!(validate("rtsp://127.0.0.1:8554/cam1", Scope::Loopback).is_ok());
        assert!(validate("rtsp://[::1]:8554/cam1", Scope::Loopback).is_ok());
        assert_eq!(validate("rtsp://192.168.1.20/s", Scope::Loopback).unwrap_err(), "destination_not_allowed");
        assert_eq!(validate("rtsp://8.8.8.8/s", Scope::Private).unwrap_err(), "destination_not_allowed");
    }

    #[test]
    fn private_scope_allows_only_private_ranges() {
        assert!(validate("rtsp://192.168.1.20/s", Scope::Private).is_ok());
        assert!(validate("rtsp://10.0.0.5:554/s", Scope::Private).is_ok());
        assert!(validate("rtsp://172.16.4.1/s", Scope::Private).is_ok());
        assert!(validate("rtsp://169.254.10.1/s", Scope::Private).is_ok());
        assert!(validate("rtsp://172.32.0.1/s", Scope::Private).is_err());
    }

    #[test]
    fn refuses_names_credentials_and_other_schemes() {
        assert_eq!(validate("rtsp://camera.local/s", Scope::Private).unwrap_err(), "host_not_ip_literal");
        assert_eq!(validate("rtsp://u:p@127.0.0.1/s", Scope::Loopback).unwrap_err(), "credentials_in_url");
        assert_eq!(validate("http://127.0.0.1/s", Scope::Loopback).unwrap_err(), "scheme_not_rtsp");
        assert_eq!(validate("file:///etc/passwd", Scope::Loopback).unwrap_err(), "scheme_not_rtsp");
    }
}
