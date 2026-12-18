//! Running the other programs NotVid uses (Node.js, HyperFrames, Remotion).

use anyhow::{Context, Result, bail};
use std::io::Read;
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

/// `exe` in a folder on `PATH`.
pub fn find_on_path(exe: &str) -> Option<PathBuf> {
    let search_path = std::env::var_os("PATH")?;
    std::env::split_paths(&search_path).map(|dir| dir.join(exe)).find(|candidate| candidate.is_file())
}

/// A Node.js program on `PATH`, else where Homebrew puts it (an app started from the
/// Dock doesn't get the shell's `PATH`).
pub fn find_node_tool(name: &str) -> Option<PathBuf> {
    let exe = if cfg!(windows) { format!("{name}.cmd") } else { name.to_string() };
    let exe = if cfg!(windows) && name == "node" { "node.exe".to_string() } else { exe };
    find_on_path(&exe).or_else(|| {
        ["/opt/homebrew/bin", "/usr/local/bin"]
            .iter()
            .map(|dir| PathBuf::from(dir).join(name))
            .find(|path| path.is_file())
    })
}

/// Run `command` until it ends or `timeout` passes. Returns its output if it succeeded;
/// otherwise an error that starts with `what` and ends with the last lines it printed.
pub fn run(mut command: Command, timeout: Duration, what: &str) -> Result<String> {
    command.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    command.env("NO_COLOR", "1").env("FORCE_COLOR", "0"); // plain text in error messages
    let mut child = command.spawn().with_context(|| format!("{what}: couldn't start it"))?;
    // Read both pipes on their own threads: a program that prints a lot would
    // otherwise wait forever for us to make room.
    let mut stdout = child.stdout.take().context("no stdout")?;
    let mut stderr = child.stderr.take().context("no stderr")?;
    let out = std::thread::spawn(move || {
        let mut text = String::new();
        let _ = stdout.read_to_string(&mut text);
        text
    });
    let err = std::thread::spawn(move || {
        let mut text = String::new();
        let _ = stderr.read_to_string(&mut text);
        text
    });

    let started = Instant::now();
    let status = loop {
        if let Some(status) = child.try_wait()? {
            break status;
        }
        if started.elapsed() > timeout {
            let _ = child.kill();
            let _ = child.wait();
            bail!("{what}: took longer than {} s", timeout.as_secs());
        }
        std::thread::sleep(Duration::from_millis(50));
    };
    let stdout = out.join().unwrap_or_default();
    let stderr = err.join().unwrap_or_default();
    if !status.success() {
        let printed = if stderr.trim().is_empty() { &stdout } else { &stderr };
        bail!("{what}: {}", error_line(printed));
    }
    Ok(stdout)
}

/// What went wrong, from a program's output: the last line that names an error (not a
/// stack frame), else the last few lines.
pub fn error_line(text: &str) -> String {
    let text = without_colors(text);
    let lines: Vec<&str> = text
        .lines()
        .map(|line| line.trim().trim_start_matches(['╰', '─', '▶', '×', '│', ' ']))
        .filter(|line| !line.is_empty() && !line.starts_with("at ") && *line != "undefined")
        .collect();
    let Some(at) = lines.iter().rposition(|line| line.to_ascii_lowercase().contains("error")) else {
        return last_lines(&lines.join("\n"), 3);
    };
    let message = lines[at].trim_start_matches("Error:").trim().trim_start_matches('×').trim();
    // Bundlers point at the spot as `╭─[18:23]` on a following line.
    let spot = lines[at + 1..].iter().find_map(|line| line.strip_prefix("╭─[").and_then(|rest| rest.strip_suffix(']')));
    match spot {
        Some(spot) => format!("{message} (at {spot})"),
        None => message.to_string(),
    }
}

/// `text` without terminal color codes (`ESC [ … m`).
fn without_colors(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '\u{1b}' && chars.peek() == Some(&'[') {
            for next in chars.by_ref() {
                if next.is_ascii_alphabetic() {
                    break;
                }
            }
        } else {
            out.push(c);
        }
    }
    out
}

/// The last `count` non-empty lines, joined with " · ".
pub fn last_lines(text: &str, count: usize) -> String {
    let lines: Vec<&str> = text.lines().map(str::trim).filter(|line| !line.is_empty()).collect();
    let tail = lines[lines.len().saturating_sub(count)..].join(" · ");
    if tail.is_empty() { "no details".into() } else { tail }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_the_error_among_stack_frames() {
        let printed = "Bundling 93%\nError:   × Module not found: Can't resolve './x.json'\n  ╭─[9:0]\n  ╰────\nundefined\n    at Object.internalBundle (bundle.js:225:19)\n";
        assert_eq!(error_line(printed), "Module not found: Can't resolve './x.json' (at 9:0)");
        assert_eq!(error_line("one\ntwo"), "one · two");
        let colored = "Error:   × Module build failed:\n  \u{1b}[31m╰─▶ \u{1b}[0m × Syntax Error: Expression expected\u{1b}[39m\n  ╭─[18:23]\n";
        assert_eq!(error_line(colored), "Syntax Error: Expression expected (at 18:23)");
    }
}
