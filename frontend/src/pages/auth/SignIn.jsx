import { useState } from "react";
import AuthLayout from "../../components/AuthLayout.jsx";
import { signIn } from "../../api/client.js";

export default function SignIn({ onSignedIn }) {
  const [loginName, setLoginName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);

    try {
      const user = await signIn({ loginName: loginName.trim(), password });
      onSignedIn(user);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "We could not sign you in. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthLayout>
      <div className="auth-card__heading">
        <p className="auth-card__eyebrow">Welcome back</p>
        <h2 id="auth-form-title">Sign in to Komjaay</h2>
        <p>Use your account name and password to continue.</p>
      </div>

      <form
        className="auth-form"
        onSubmit={handleSubmit}
        aria-labelledby="auth-form-title"
        aria-busy={isSubmitting}
      >
        <label className="auth-field" htmlFor="login-name">
          <span className="auth-field__label">Account name</span>
          <input
            className="auth-input"
            id="login-name"
            name="login_name"
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck="false"
            required
            minLength={3}
            maxLength={80}
            value={loginName}
            onChange={(event) => {
              setLoginName(event.target.value);
              setError("");
            }}
            placeholder="Your account name"
          />
          <span className="auth-field__hint">
            Use the name you registered with.
          </span>
        </label>

        <label className="auth-field" htmlFor="sign-in-password">
          <span className="auth-field__label">Password</span>
          <input
            className="auth-input"
            id="sign-in-password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            maxLength={1024}
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              setError("");
            }}
            placeholder="Enter your password"
          />
        </label>

        {error && (
          <p className="auth-form__error" role="alert">
            <span aria-hidden="true">!</span> {error}
          </p>
        )}

        <button className="auth-submit" type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Signing in…" : "Sign in"}
          {!isSubmitting && <span aria-hidden="true">↗</span>}
        </button>
      </form>

      <p className="auth-switch">
        New to Komjaay? <a href="/register">Create an account</a>
      </p>
    </AuthLayout>
  );
}
