#define _GNU_SOURCE
#include <dlfcn.h>
#include <string.h>
#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>
/* Engineering-container shim for tools/linux-container/with-display.sh only. Never shipped. Xvfb compiles keymaps with
   /usr/bin/xkbcomp into /var/lib/xkb, both read-only here. Redirect both. */
static const char *env_or(const char *k, const char *d) { const char *v = getenv(k); return v && *v ? v : d; }
static void rewrite(const char *in, char *out, size_t n) {
  const char *SR = env_or("SFL_SYSROOT", "/nonexistent"); const char *OUT = env_or("SFL_XKB_OUT", "/tmp/");
  char tmp[8192]; snprintf(tmp, sizeof tmp, "%s", in);
  const char *pairs[2][2] = {{"/usr/bin/xkbcomp", NULL}, {"/var/lib/xkb/", NULL}};
  char a[512]; snprintf(a, sizeof a, "%s/usr/bin/xkbcomp", SR);
  pairs[0][1] = a; pairs[1][1] = OUT;
  for (int p = 0; p < 2; p++) {
    char res[8192] = ""; const char *s = tmp; const char *h;
    while ((h = strstr(s, pairs[p][0]))) { strncat(res, s, h - s); strcat(res, pairs[p][1]); s = h + strlen(pairs[p][0]); }
    strcat(res, s); snprintf(tmp, sizeof tmp, "%s", res);
  }
  snprintf(out, n, "%s", tmp);
}
int execve(const char *path, char *const argv[], char *const envp[]) {
  static int (*real)(const char *, char *const[], char *const[]);
  if (!real) real = dlsym(RTLD_NEXT, "execve");
  static char bufs[8][8192]; char *nargv[64]; int i = 0;
  for (; argv[i] && i < 62; i++) { if (i < 8 && strlen(argv[i]) < 7000) { rewrite(argv[i], bufs[i], 8192); nargv[i] = bufs[i]; } else nargv[i] = argv[i]; }
  nargv[i] = NULL;
  static char pb[4096]; rewrite(path, pb, sizeof pb);
  return real(pb, nargv, envp);
}
FILE *fopen(const char *path, const char *mode) {
  static FILE *(*real)(const char *, const char *);
  if (!real) real = dlsym(RTLD_NEXT, "fopen");
  char b[4096]; if (path && strstr(path, "/var/lib/xkb/")) { rewrite(path, b, sizeof b); return real(b, mode); }
  return real(path, mode);
}
int unlink(const char *path) {
  static int (*real)(const char *);
  if (!real) real = dlsym(RTLD_NEXT, "unlink");
  char b[4096]; if (strstr(path, "/var/lib/xkb/")) { rewrite(path, b, sizeof b); return real(b); }
  return real(path);
}
