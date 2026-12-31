/** Echo a user-supplied value only when it cannot be a pasted deploy token. */
export const shown = (value: string) => (/nomli_dt_/i.test(value) ? "(hidden)" : value);

/** Server text goes to a terminal: control characters would let it rewrite the screen. */
export const plain = (v: unknown) => String(v).replace(/[\p{Cc}\p{Cf}]/gu, "?");

export const en = {
  usage: [
    "Usage: nomli kit <command>",
    "",
    "  init <dir> --tenant <slug>   Create a site from the starter",
    "  dev                          Run the site locally",
    "  deploy [--dir <path>] [--api <url>]",
    "                               Upload a deployment (token from NOMLI_DEPLOY_TOKEN)",
    "  deployments [--api <url>]    List the last 20 deployments",
    "",
    'Child themes have their own commands: run "nomli theme help".',
  ].join("\n"),
  unknownCommand: (name: string) => `Unknown command "${name}". Run "nomli kit help".`,
  unknownThemeCommand: (name: string) => `Unknown command "${name}". Run "nomli theme help".`,
  unknownOption: (name: string) => `Unknown option ${name}. Run "nomli kit help".`,
  badArguments: 'Unexpected arguments. Run "nomli kit help".',
  badThemeArguments: 'Unexpected arguments. Run "nomli theme help".',
  unknownThemeOption: (name: string) => `Unknown option ${name}. Run "nomli theme help".`,
  tokenFlag: "The deploy token is read only from the NOMLI_DEPLOY_TOKEN environment variable.",
  tokenMissing: "Set NOMLI_DEPLOY_TOKEN to a deploy token from the Website screen.",
  tokenMalformed: "NOMLI_DEPLOY_TOKEN is not a Nomli deploy token.",
  tokenRefused: (hint: string) =>
    `The deploy token ${hint} was refused. It may be revoked, or its owner may no longer deploy.`,
  wrongTenant: (tenant: string, hint: string) =>
    `The deploy token ${hint} does not belong to the tenant "${tenant}".`,
  insecureApi: (url: string) =>
    `Refusing to send the deploy token to ${url}: use https, or a localhost address.`,
  badApi: "The deploy API must be an http or https URL without credentials, query or fragment.",
  configMissing: (path: string) => `No nomli.json in ${path}. Run "nomli kit init" first.`,
  configInvalid: (detail: string) => `nomli.json is invalid: ${detail}`,
  outputOutsideRoot: "nomli.json output must stay inside the site folder.",
  outputMissing: (path: string) => `Nothing to deploy: ${shown(path)} is not a folder.`,
  symlink: (path: string) => `${path}: symbolic links are not deployed`,
  notAFile: (path: string) => `${path}: only regular files are deployed`,
  attributionMissing: 'The deployment was not uploaded: the site has no "Powered by Nomli" line.',
  attributionHelp: (html: string) => [
    "  Every Kit site shows it. Either:",
    "  - update @nomli/kit and keep NomliProvider around the site, which adds the line,",
    "    or place it yourself with <PoweredBy />",
    `  - or, without @nomli/kit, add this to your footer: ${html}`,
  ],
  problemsFound: "The deployment was not uploaded:",
  problem: (path: string, reason: string, where = "") =>
    `  ${path}: ${reason}${where ? ` (${where})` : ""}`,
  videoTooLarge: (path: string, mib: number) =>
    `  ${path}: this video is over the ${mib} MiB limit for one video. Compress it or host it elsewhere.`,
  setProblem: (reason: string) =>
    reason === "too_large"
      ? "  The theme is over the size limits."
      : reason === "too_many"
        ? "  The theme has more files than a push allows."
        : `  The whole theme: ${reason}`,
  lintFinding: (path: string, line: string, rule: string, severity: string) =>
    `  ${path}:${line} ${rule} (${severity})`,
  scanFinding: (path: string, rule: string, severity: string, detail: string) =>
    `  ${path} ${rule} (${severity}): ${detail}`,
  installNotFound:
    "The theme install in nomli.json (theme.installId) was not found for this tenant.",
  buildFailed: (code: number) => `The build failed with exit code ${code}.`,
  building: "Building the site...",
  creating: (files: number) => `Sending the manifest for ${files} files...`,
  uploading: (count: number) => `Uploading ${count} new files...`,
  deployed: (id: string) => `Deployed ${id}. Publish it from the Website screen.`,
  preview: (url: string) => `Preview: ${url}`,
  network: (origin: string) => `Could not reach the deploy API at ${origin}.`,
  storageUnavailable: "Site storage is unavailable right now. Try again shortly.",
  serverError: (status: number) =>
    `The deploy API failed with status ${status}. Try again shortly.`,
  refused: (status: number, code: string) =>
    `The deploy API refused the request (${status} ${code}).`,
  unexpectedDigest: (digest: string) => `The deploy API asked for an unknown file ${digest}.`,
  noDeployments: "No deployments yet.",
  deploymentRow: (id: string, status: string, files: number, bytes: number, at: string) =>
    `${id}  ${status.padEnd(9)}  ${String(files).padStart(5)} files  ${String(bytes).padStart(10)} bytes  ${at}`,
  themeUsage: [
    "Usage: nomli theme <command>",
    "",
    "  push [dir] [--api <url>]     Upload the child theme files to the draft (default folder: theme)",
    "  pull [dir] [--api <url>] [--force]",
    "                               Write the draft's child theme files into a folder",
    "",
    "The token comes from NOMLI_DEPLOY_TOKEN and the install id from theme.installId in nomli.json.",
  ].join("\n"),
  themeInstallMissing:
    "Set theme.installId in nomli.json to the theme install this folder belongs to.",
  themeDirMissing: (path: string) => `${shown(path)} is not a folder.`,
  themeNothingToPush: "Nothing to push: the theme folder has no files.",
  themeBadPath: "not a theme file path",
  themeSkipped: (count: number) => `Skipped ${count} hidden files or folders.`,
  themePushing: (files: number) => `Sending the manifest for ${files} theme files...`,
  themePushed: (id: string) => `Pushed ${id} to the draft. Publish it from the theme editor.`,
  pullEmpty: "The draft has no child files. Nothing was written.",
  pullDuplicate: "listed twice",
  pullHidden: "the draft contains a hidden file or folder",
  pullSizeConflict: "the same hash is listed with a different size",
  pullSetTooLarge: "The listed files are larger than a theme may be.",
  pullRefused: "Nothing was written:",
  pullTooMany: (limit: number) => `The draft lists more than ${limit} files.`,
  pullTooLarge: "listed larger than the size limit",
  pullFileAndFolder: "is a file and also a folder in the listing",
  pullCaseCollision: "differs only by letter case from another listed path",
  pullBlobOversize: "A downloaded file is larger than its listed size.",
  pullWriteFailed: (path: string, code: string) => `Could not write ${path} (${code}).`,
  pathLine: (path: string) => `  ${path}`,
  pullExists: "These files already exist. Run again with --force to overwrite them:",
  pullSymlink: "symbolic links are not written through",
  pullBlocked: "a file is in the way",
  pullDigest: "the downloaded bytes do not match the listed hash",
  pullDone: (count: number, dir: string) => `Wrote ${count} files to ${shown(dir)}.`,
  initTenantRequired: "Pass the tenant slug: nomli kit init <dir> --tenant <slug>.",
  initDirRequired: "Pass the folder to create: nomli kit init <dir> --tenant <slug>.",
  initTenantInvalid: (slug: string) => `"${shown(slug)}" is not a tenant slug.`,
  initNotEmpty: (path: string) => `${shown(path)} already exists and is not empty.`,
  initNoTemplate: "The starter template is missing from this install.",
  initDone: (path: string) =>
    `Created ${shown(path)}. Next: cd into it, install its packages and run "nomli kit dev".`,
  devKeyMissing: "Set NOMLI_PUBLISHABLE_KEY to a publishable key from the Website screen.",
  devSandboxOnly:
    "On localhost only sandbox tenants answer the storefront API; other tenants need a deployed site.",
};
