# File format, version 1

An exported file (`name.untangle.json`) is one workspace as JSON. The types are in
`src/document/types.ts`, and the checks are in `src/storage/file.ts` and `src/document/check.ts`.

| Field                    | Holds                                                                     |
| ------------------------ | ------------------------------------------------------------------------- |
| `schema`                 | `1`                                                                       |
| `id`, `name`             | Identity. On opening, a taken id is replaced with a new one.              |
| `createdAt`, `updatedAt` | ISO times                                                                 |
| `nodes`                  | By id: name, description, position, size, color, icon, ports, group, meta |
| `connections`            | By id: `from`, `to`, direction, label, color, and the cable itself        |
| `connections[].cable`    | `path` (resting shape, 24 points or fewer), `slack`, `clips`              |
| `groups`                 | By id: name, color. Membership is on the node (`groupId`).                |
| `bundles`                | By id: name, `ties`, and `members` in lane order                          |
| `cableOrder`             | Connection ids, bottom to top                                             |
| `settings`               | `grid` spacing or null, `slack`                                           |
| `viewport`               | Where the view was                                                        |

## Reading a file

1. Refuse more than 10 MB before reading it.
2. Parse, then check the version. A newer version is refused with a message that says so.
3. Move older versions up, one step at a time (`migrate`).
4. Check every field. Unknown fields are dropped. An unknown color becomes grey.
5. Check that the parts agree (`findProblems`): every end exists, every connection is allowed, no
   cable is in two bundles, and so on.

If any step fails, the open workspace is left alone and the reason is shown.

Limits: 2,000 nodes, 5,000 connections, 200 ports on a node. Ids are letters, digits, `-` and `_`,
64 at most, and never the name of something built into the language.

## Changing the format

Raise `SCHEMA`, add a step to `migrate`, keep a sample of the old version as a test, and note the
change here.
