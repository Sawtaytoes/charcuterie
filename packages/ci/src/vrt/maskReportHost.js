#!/usr/bin/env node
/**
 * Print an `::add-mask::` workflow command for each private host name the
 * VRT job knows, so no later step can print one in a public log.
 *
 * GitHub masks a secret's exact value, case-sensitively. reg-suit, the S3
 * client, and a DNS error print the host in other forms: with another
 * scheme, with no scheme, without the port, in lower case, or an IPv6
 * literal without brackets. So each of those spellings is masked as well.
 * GitHub and Forgejo do not print the `::add-mask::` line itself.
 *
 * With `--redact`, it instead copies standard input to standard output with
 * every host spelling replaced by `***`, ignoring letter case. The steps
 * that talk to the store pipe their output through it, because an error
 * can name a host in a case that no mask matches (a certificate's name in
 * a TLS error, for example), and a mask is case-sensitive.
 *
 * Environment (from the job):
 *   VRT_REPORT_BASE_URL   report host, a URL
 *   VRT_S3_PUBLIC_URL     report host, a URL or a bare host
 *   VRT_S3_ENDPOINT       S3 API endpoint, a URL
 */

import { resolve } from "node:path"
import { createInterface } from "node:readline"
import { fileURLToPath } from "node:url"

export const MASKED_VARIABLES = Object.freeze([
  "VRT_REPORT_BASE_URL",
  "VRT_S3_PUBLIC_URL",
  "VRT_S3_ENDPOINT",
])

/**
 * Every spelling of a value's host that a log line may carry: as written
 * (GitHub's masks are case-sensitive, and a client may print the host as
 * configured), as a URL parser normalizes it (lower case), and an IPv6
 * literal with and without its brackets. Empty when the value has no host.
 *
 * @param {string | undefined} value
 * @returns {string[]}
 */
export const hostSpellingsOf = (value) => {
  const text = (value ?? "").trim()

  if (text === "") {
    return []
  }

  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text)
  const authority = (
    hasScheme
      ? text.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "")
      : text
  )
    .split(/[/?#]/, 1)[0]
    .replace(/^.*@/, "")
  const written = authority.startsWith("[")
    ? authority.slice(0, authority.indexOf("]") + 1)
    : authority.replace(/:\d*$/, "")

  /** @type {string | null} */
  let normalized = null

  try {
    normalized =
      new URL(hasScheme ? text : `https://${text}`)
        .hostname || null
  } catch {
    normalized = null
  }

  const spellings = [written, normalized]
    .filter(
      /** @returns {host is string} */
      (host) =>
        host != null && host !== "" && host !== "[]",
    )
    .flatMap((host) =>
      host.startsWith("[") && host.endsWith("]")
        ? [host, host.slice(1, -1)]
        : [host],
    )

  return [...new Set(spellings)]
}

/**
 * Each distinct host spelling to mask, in the order the variables are
 * listed.
 *
 * @param {Record<string, string | undefined>} env
 * @returns {string[]}
 */
export const hostNamesToMask = (env) => [
  ...new Set(
    MASKED_VARIABLES.flatMap((name) =>
      hostSpellingsOf(env[name]),
    ),
  ),
]

/**
 * Replace every occurrence of each host, in any letter case, with `***`.
 *
 * @param {string} text
 * @param {string[]} hosts
 * @returns {string}
 */
export const redactHosts = (text, hosts) =>
  [...hosts]
    .sort((a, b) => b.length - a.length)
    .reduce(
      (redacted, host) =>
        redacted.replace(
          new RegExp(
            host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
            "gi",
          ),
          "***",
        ),
      text,
    )

const isMain =
  process.argv[1] != null &&
  resolve(process.argv[1]) ===
    fileURLToPath(import.meta.url)

if (isMain) {
  const hosts = hostNamesToMask(process.env)

  if (process.argv.includes("--redact")) {
    for await (const line of createInterface({
      crlfDelay: Number.POSITIVE_INFINITY,
      input: process.stdin,
    })) {
      process.stdout.write(`${redactHosts(line, hosts)}\n`)
    }
  } else {
    for (const host of hosts) {
      console.log(`::add-mask::${host}`)
    }
  }
}
