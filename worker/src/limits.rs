//! Self-applied process restrictions. The worker only reads one camera stream
//! and writes framed access units to its stdout pipe. Anything else is denied
//! where the platform allows it cheaply. These are defence in depth, not a
//! substitute for the OS firewall rules planned for installed builds.

pub fn apply() -> Vec<&'static str> {
    #[allow(unused_mut)]
    let mut applied = Vec::new();
    #[cfg(unix)]
    unsafe {
        let set = |res, value: libc::rlim_t| {
            let limit = libc::rlimit { rlim_cur: value, rlim_max: value };
            libc::setrlimit(res, &limit) == 0
        };
        // No regular file can grow beyond zero bytes, so no frame can be cached on disk.
        if set(libc::RLIMIT_FSIZE, 0) { applied.push("no-file-writes"); }
        if set(libc::RLIMIT_CORE, 0) { applied.push("no-core-dumps"); }
        if set(libc::RLIMIT_NOFILE, 256) { applied.push("fd-limit-256"); }
        #[cfg(target_os = "linux")]
        {
            if libc::prctl(libc::PR_SET_PDEATHSIG, libc::SIGKILL) == 0 { applied.push("exit-with-host"); }
            if libc::prctl(libc::PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0) == 0 { applied.push("no-new-privileges"); }
            if libc::prctl(libc::PR_SET_DUMPABLE, 0) == 0 { applied.push("not-dumpable"); }
            if set(libc::RLIMIT_AS, 2 << 30) { applied.push("address-space-2GiB"); }
        }
    }
    #[cfg(windows)]
    unsafe {
        use windows_sys::Win32::System::JobObjects::*;
        use windows_sys::Win32::System::Threading::GetCurrentProcess;
        let job = CreateJobObjectW(std::ptr::null(), std::ptr::null());
        if !job.is_null() {
            let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
            info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
                | JOB_OBJECT_LIMIT_PROCESS_MEMORY
                | JOB_OBJECT_LIMIT_DIE_ON_UNHANDLED_EXCEPTION
                | JOB_OBJECT_LIMIT_ACTIVE_PROCESS;
            info.BasicLimitInformation.ActiveProcessLimit = 2;
            info.ProcessMemoryLimit = 512 << 20;
            let ok = SetInformationJobObject(job, JobObjectExtendedLimitInformation, &info as *const _ as _, std::mem::size_of_val(&info) as u32);
            let ui = JOBOBJECT_BASIC_UI_RESTRICTIONS {
                UIRestrictionsClass: JOB_OBJECT_UILIMIT_DESKTOP | JOB_OBJECT_UILIMIT_DISPLAYSETTINGS | JOB_OBJECT_UILIMIT_EXITWINDOWS
                    | JOB_OBJECT_UILIMIT_GLOBALATOMS | JOB_OBJECT_UILIMIT_HANDLES | JOB_OBJECT_UILIMIT_READCLIPBOARD
                    | JOB_OBJECT_UILIMIT_SYSTEMPARAMETERS | JOB_OBJECT_UILIMIT_WRITECLIPBOARD,
            };
            let ok_ui = SetInformationJobObject(job, JobObjectBasicUIRestrictions, &ui as *const _ as _, std::mem::size_of_val(&ui) as u32);
            if ok != 0 && AssignProcessToJobObject(job, GetCurrentProcess()) != 0 {
                applied.push("job-memory-512MiB");
                applied.push("job-two-processes");
                applied.push("job-kill-on-close");
                if ok_ui != 0 { applied.push("job-ui-restrictions"); }
            }
            // The handle stays open for the life of the worker on purpose.
        }
    }
    applied
}
