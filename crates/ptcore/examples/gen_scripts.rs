// Writes the shell scripts to a folder so they can be inspected or syntax-checked.
fn main() {
    let dir = std::env::args().nth(1).expect("usage: gen_scripts <dir>");
    let s = ptcore::shell_scripts::write_shell_scripts(std::path::Path::new(&dir), &ptcore::shortcuts::default_shortcuts()).unwrap();
    println!("{}", s.sh.display());
}
