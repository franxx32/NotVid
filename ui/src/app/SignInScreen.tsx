/**
 * Shown instead of the app when the server doesn't recognise this tab
 * (it wasn't opened from the link the CLI prints). See server/security.rs.
 */
export function SignInScreen() {
  return (
    <div className="signin">
      <div className="signin-card">
        <h1>Open NotVid from your terminal</h1>
        <p>
          This page needs the link NotVid prints when it starts, so other websites can't read your videos and notes. Run <code>npx notvid</code> in the folder with
          your videos and open the link it shows.
        </p>
      </div>
    </div>
  );
}
