//! Memory and CPU accounting.
//!
//! The worker reports its own figures in every stats message, so the host does
//! not have to sample it from outside (on Windows that meant a PowerShell query
//! per sample). Two memory bases are reported:
//!
//! * `official`: the basis used for the SL-A01a acceptance figures. Linux PSS,
//!   macOS resident size, Windows working set.
//! * `private`: memory that belongs to the process alone. Linux private pages,
//!   macOS physical footprint (Activity Monitor's "Memory" column), Windows
//!   private bytes (commit charge).
//!
//! The counting allocator adds the bytes the worker itself holds on its heap, so
//! a genuine leak (live heap rising) can be told apart from allocator retention
//! and page warm-up (live heap flat while resident memory rises).
//!
//! The same functions serve the bench probe binary for other processes of the
//! same user (Electron's own metrics give only a working set on macOS).

use std::alloc::{GlobalAlloc, Layout, System};
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};

pub struct Counting;

pub static LIVE: AtomicUsize = AtomicUsize::new(0);
pub static PEAK: AtomicUsize = AtomicUsize::new(0);
pub static ALLOCS: AtomicU64 = AtomicU64::new(0);

fn added(size: usize) {
    ALLOCS.fetch_add(1, Ordering::Relaxed);
    let now = LIVE.fetch_add(size, Ordering::Relaxed) + size;
    PEAK.fetch_max(now, Ordering::Relaxed);
}

unsafe impl GlobalAlloc for Counting {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        let p = System.alloc(layout);
        if !p.is_null() {
            added(layout.size());
        }
        p
    }

    unsafe fn alloc_zeroed(&self, layout: Layout) -> *mut u8 {
        let p = System.alloc_zeroed(layout);
        if !p.is_null() {
            added(layout.size());
        }
        p
    }

    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        System.dealloc(ptr, layout);
        LIVE.fetch_sub(layout.size(), Ordering::Relaxed);
    }

    unsafe fn realloc(&self, ptr: *mut u8, layout: Layout, new_size: usize) -> *mut u8 {
        let p = System.realloc(ptr, layout, new_size);
        if !p.is_null() {
            LIVE.fetch_sub(layout.size(), Ordering::Relaxed);
            added(new_size);
        }
        p
    }
}

#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
pub struct Usage {
    pub official: Option<u64>,
    pub private: Option<u64>,
    pub cpu_ms: Option<u64>,
}

pub const OFFICIAL_BASIS: &str = if cfg!(target_os = "linux") { "pss" } else if cfg!(target_os = "macos") { "resident" } else { "workingSet" };
pub const PRIVATE_BASIS: &str = if cfg!(target_os = "linux") { "private" } else if cfg!(target_os = "macos") { "footprint" } else { "privateBytes" };

pub fn current() -> Usage {
    of(std::process::id(), true)
}

#[cfg(target_os = "linux")]
pub fn of(pid: u32, _own: bool) -> Usage {
    let mut usage = Usage::default();
    if let Ok(text) = std::fs::read_to_string(format!("/proc/{pid}/smaps_rollup")) {
        let field = |name: &str| text.lines().find(|l| l.starts_with(name)).and_then(|l| l.split_whitespace().nth(1)).and_then(|v| v.parse::<u64>().ok());
        usage.official = field("Pss:").map(|k| k * 1024);
        usage.private = match (field("Private_Clean:"), field("Private_Dirty:")) {
            (Some(a), Some(b)) => Some((a + b) * 1024),
            _ => None,
        };
    }
    if let Ok(stat) = std::fs::read_to_string(format!("/proc/{pid}/stat")) {
        // Fields after the parenthesised command name; utime and stime are the 12th and 13th.
        if let Some(rest) = stat.rsplit_once(')').map(|(_, r)| r) {
            let f: Vec<&str> = rest.split_whitespace().collect();
            if f.len() > 12 {
                let ticks = unsafe { libc::sysconf(libc::_SC_CLK_TCK) }.max(1) as u64;
                if let (Ok(u), Ok(s)) = (f[11].parse::<u64>(), f[12].parse::<u64>()) {
                    usage.cpu_ms = Some((u + s) * 1000 / ticks);
                }
            }
        }
    }
    usage
}

#[cfg(target_os = "macos")]
pub fn of(pid: u32, _own: bool) -> Usage {
    #[repr(C)]
    #[derive(Default)]
    struct RusageInfoV2 {
        uuid: [u8; 16],
        user_time: u64,
        system_time: u64,
        pkg_idle_wkups: u64,
        interrupt_wkups: u64,
        pageins: u64,
        wired_size: u64,
        resident_size: u64,
        phys_footprint: u64,
        proc_start_abstime: u64,
        proc_exit_abstime: u64,
        child_user_time: u64,
        child_system_time: u64,
        child_pkg_idle_wkups: u64,
        child_interrupt_wkups: u64,
        child_pageins: u64,
        child_elapsed_abstime: u64,
        diskio_bytesread: u64,
        diskio_byteswritten: u64,
    }
    #[repr(C)]
    #[derive(Default)]
    struct Timebase {
        numer: u32,
        denom: u32,
    }
    extern "C" {
        fn proc_pid_rusage(pid: i32, flavor: i32, buffer: *mut std::ffi::c_void) -> i32;
        fn mach_timebase_info(info: *mut Timebase) -> i32;
    }
    const RUSAGE_INFO_V2: i32 = 2;
    let mut info = RusageInfoV2::default();
    let ok = unsafe { proc_pid_rusage(pid as i32, RUSAGE_INFO_V2, &mut info as *mut _ as *mut std::ffi::c_void) } == 0;
    if !ok {
        return Usage::default();
    }
    let mut tb = Timebase::default();
    let ns = if unsafe { mach_timebase_info(&mut tb) } == 0 && tb.denom != 0 {
        (info.user_time + info.system_time) as u128 * tb.numer as u128 / tb.denom as u128
    } else {
        (info.user_time + info.system_time) as u128
    };
    Usage { official: Some(info.resident_size), private: Some(info.phys_footprint), cpu_ms: Some((ns / 1_000_000) as u64) }
}

#[cfg(windows)]
pub fn of(pid: u32, own: bool) -> Usage {
    use windows_sys::Win32::Foundation::{CloseHandle, FILETIME};
    use windows_sys::Win32::System::ProcessStatus::{K32GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS, PROCESS_MEMORY_COUNTERS_EX};
    use windows_sys::Win32::System::Threading::{GetCurrentProcess, GetProcessTimes, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION};
    unsafe {
        let handle = if own { GetCurrentProcess() } else { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid) };
        if handle.is_null() {
            return Usage::default();
        }
        let mut usage = Usage::default();
        let mut counters: PROCESS_MEMORY_COUNTERS_EX = std::mem::zeroed();
        counters.cb = std::mem::size_of::<PROCESS_MEMORY_COUNTERS_EX>() as u32;
        if K32GetProcessMemoryInfo(handle, &mut counters as *mut _ as *mut PROCESS_MEMORY_COUNTERS, counters.cb) != 0 {
            usage.official = Some(counters.WorkingSetSize as u64);
            usage.private = Some(counters.PrivateUsage as u64);
        }
        let zero = FILETIME { dwLowDateTime: 0, dwHighDateTime: 0 };
        let (mut c, mut e, mut k, mut u) = (zero, zero, zero, zero);
        if GetProcessTimes(handle, &mut c, &mut e, &mut k, &mut u) != 0 {
            let t = |f: FILETIME| ((f.dwHighDateTime as u64) << 32) | f.dwLowDateTime as u64;
            usage.cpu_ms = Some((t(k) + t(u)) / 10_000);
        }
        if !own {
            CloseHandle(handle);
        }
        usage
    }
}

#[cfg(not(any(target_os = "linux", target_os = "macos", windows)))]
pub fn of(_pid: u32, _own: bool) -> Usage {
    Usage::default()
}

pub fn heap() -> (usize, usize, u64) {
    (LIVE.load(Ordering::Relaxed), PEAK.load(Ordering::Relaxed), ALLOCS.load(Ordering::Relaxed))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn own_usage_is_reported_on_supported_platforms() {
        let u = current();
        if cfg!(any(target_os = "linux", target_os = "macos", windows)) {
            assert!(u.official.unwrap_or(0) > 0, "official memory missing: {u:?}");
            assert!(u.private.unwrap_or(0) > 0, "private memory missing: {u:?}");
            assert!(u.cpu_ms.is_some());
        }
    }

    #[test]
    fn missing_process_reports_nothing() {
        // Process ids are never this large on the supported platforms.
        let u = of(4_000_000_000, false);
        assert_eq!(u.official, None);
    }
}
