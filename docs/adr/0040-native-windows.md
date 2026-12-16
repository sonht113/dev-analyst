# 0040. Native Windows process, cache and compiler boundaries

Accepted 2026-12-16 for the workspace.

## Context

Native Windows cannot execute a Unix shebang, signal a negative process group or protect SQLite with POSIX mode bits. The Next compiler also needs a local transport on this platform.

## Decision

- Launch native Windows executables using explicit paths, argument arrays and no shell. Claude keeps its executable identity checks, restricted environment and capability checks. Use the system taskkill executable to terminate its process tree on cancellation. A Windows editor that stays open can be the GUI itself, so release its process handle after the launch window.
- Use the current user's SID and Windows ACLs for newly created cache directories and the database. Fall back to the existing cache failure path when ACL setup fails.
- Give each Next development compiler a random Windows named pipe and a separate 256-bit key inherited by compiler workers. Verify the key before dispatch and clear it on close. Keep the key out of loader options and browser traffic. The existing workspace, revision and queue checks still apply. POSIX retains its owner-only Unix socket.

## Consequences

Local developer processes and their environment remain trusted. Native Windows tests run real child processes with an owned launcher, use directory junctions for link traversal and check cache permissions through the Windows ACL. No shell scripts or real editor or Claude account are required for these tests.
