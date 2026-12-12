# Security Policy

## Supported versions

`path2draw` (including `path2draw/ui` and the `p2d` CLI) is at 0.x. Only the latest release (and the latest commit on `main`) gets security fixes.

## Reporting a vulnerability

Please do not open a public issue for a security problem.

Report it privately with GitHub's [Private vulnerability reporting](https://github.com/kmk2t/path2draw/security/advisories/new): open the **Security** tab of this repository and choose **Report a vulnerability**.

Please include:

- The affected package or command version (the `path2draw` version, or `p2d --version`).
- A minimal way to reproduce the problem.
- What you expected to happen and what happened instead, along with the impact you expect.

This is a small project, so reports are answered on a best-effort basis. You will get a reply as soon as the maintainer can read it, and the fix and disclosure timeline are agreed with you in that advisory.

## Design expectations for `p2d`

The security boundaries of `p2d` (built from `packages/path2draw/src/p2d`) are described in the [Safety section of its manual](packages/path2draw/docs/p2d.md#safety): it listens on the local network (on `127.0.0.1` only when there is no network address), every request requires a random token (including `GET /image`), it accepts one drawing and then exits, and it makes no external connections. Behavior that differs from that description is a bug worth reporting.

Things that are not vulnerabilities by themselves:

- Anyone on your network who knows the URL can open the page, and see the `--image` picture, until the drawing is sent. The command listens on the local network so that one URL works on a phone and on a computer, and prints a warning at every start; its README advises against using it on shared or public networks.
- Drawings are left in a temporary folder (or at the `--save` path) until you delete them.
