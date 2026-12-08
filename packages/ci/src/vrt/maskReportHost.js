#!/usr/bin/env node
/**
 * Print an `::add-mask::` workflow command for each private host name the
 * VRT job knows, so no later step can print one in a public log.
 *
 * GitHub masks a secret's exact value. reg-suit, the S3 client, and a DNS
 * error print the host in other forms: with another scheme, with no scheme,
 * or without the port. So the bare host name of each URL is masked as well.
 * GitHub and Forgejo do not print the `::add-mask::` line itself.
 *
 * Environment (from the job):
 *   VRT_REPORT_BASE_URL   report host, a URL
 *   VRT_S3_PUBLIC_URL     report host, a URL or a bare host
 *   VRT_S3_ENDPOINT       S3 API endpoint, a URL
 */

import { resolve } from "node:path"
import { fileURLToPath } from "node:url"

export const MASKED_VARIABLES = Object.freeze([
  "VRT_REPORT_BASE_URL",
  "VRT_S3_PUBLIC_URL",
  "VRT_S3_ENDPOINT",
])

/**
 * The bare host name of a URL or of a host written without a scheme, or
 * null when the value has none.
 *
 * @param {string | undefined} value
 * @returns {string | null}
 */
export const hostNameOf = (value) => {
  const text = (value ?? "").trim()

  if (text === "") {
    return null
  }

  try {
    const { hostname } = new URL(
      /^[a-z][a-z0-9+.-]*:\/\//i.test(text)
        ? text
        : `https://${text}`,
    )

    return hostname === "" ? null : hostname
  } catch {
    return null
  }
}

/**
 * Each distinct host name to mask, in the order the variables are listed.
 *
 * @param {Record<string, string | undefined>} env
 * @returns {string[]}
 */
export const hostNamesToMask = (env) => [
  ...new Set(
    MASKED_VARIABLES.map((name) =>
      hostNameOf(env[name]),
    ).filter(
      /** @returns {host is string} */
      (host) => host != null,
    ),
  ),
]

const isMain =
  process.argv[1] != null &&
  resolve(process.argv[1]) ===
    fileURLToPath(import.meta.url)

if (isMain) {
  for (const host of hostNamesToMask(process.env)) {
    console.log(`::add-mask::${host}`)
  }
}
