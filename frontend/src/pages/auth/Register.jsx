import { useState } from "react";
import AuthLayout from "../../components/AuthLayout.jsx";
import { registerAccount } from "../../api/client.js";

export default function Register() {
  const [loginName, setLoginName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [error, setError] = useState("");
  const [createdAccount, setCreatedAccount] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setPasswordError("");

    if (password !== confirmPassword) {
      setPasswordError("The passwords do not match yet.");
      return;
    }

    setIsSubmitting(true);

    try {
      const user = await registerAccount({
        loginName: loginName.trim(),
        password,
      });
      setCreatedAccount(user);
      setPassword("");
      setConfirmPassword("");
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "We could not create your account. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthLayout>
      <div className="auth-card__heading">
        <p className="auth-card__eyebrow">A good place to start</p>
        <h2 id="auth-form-title">
          {createdAccount ? "Your account is ready" : "Create your account"}
        </h2>
        <p>
          {createdAccount
            ? "Your Komjaay account has been created successfully."
            : "Choose an account name and password to get started."}
        </p>
      </div>

      {createdAccount ? (
        <div className="auth-success" role="status">
          <span className="auth-success__icon" aria-hidden="true">
            ✓
          </span>
          <p>
            Welcome, <strong>{createdAccount.login_name}</strong>. You can sign
            in now and start browsing drinks.
          </p>
          <a className="auth-submit auth-submit--link" href="/signin">
            Continue to sign in <span aria-hidden="true">↗</span>
          </a>
        </div>
      ) : (
        <form
          className="auth-form"
          onSubmit={handleSubmit}
          aria-labelledby="auth-form-title"
          aria-busy={isSubmitting}
        >
          <label className="auth-field" htmlFor="register-login-name">
            <span className="auth-field__label">Account name</span>
            <input
              className="auth-input"
              id="register-login-name"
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
              placeholder="At least 3 characters"
            />
            <span className="auth-field__hint">
              3–80 characters. This is how you will sign in.
            </span>
          </label>

          <label className="auth-field" htmlFor="register-password">
            <span className="auth-field__label">Password</span>
            <input
              className="auth-input"
              id="register-password"
              name="password"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              maxLength={1024}
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                setPasswordError("");
                setError("");
              }}
              placeholder="At least 8 characters"
            />
          </label>

          <label className="auth-field" htmlFor="confirm-password">
            <span className="auth-field__label">Confirm password</span>
            <input
              className="auth-input"
              id="confirm-password"
              name="confirm_password"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              maxLength={1024}
              aria-invalid={Boolean(passwordError)}
              aria-describedby={
                passwordError ? "password-match-error" : undefined
              }
              value={confirmPassword}
              onChange={(event) => {
                setConfirmPassword(event.target.value);
                setPasswordError("");
                setError("");
              }}
              placeholder="Enter the password again"
            />
            {passwordError && (
              <span className="auth-field__error" id="password-match-error">
                {passwordError}
              </span>
            )}
          </label>

          {error && (
            <p className="auth-form__error" role="alert">
              <span aria-hidden="true">!</span> {error}
            </p>
          )}

          <button
            className="auth-submit"
            type="submit"
            disabled={isSubmitting}
          >
            {isSubmitting ? "Creating account…" : "Create account"}
            {!isSubmitting && <span aria-hidden="true">↗</span>}
          </button>
        </form>
      )}

      {!createdAccount && (
        <p className="auth-switch">
          Already have an account? <a href="/signin">Sign in</a>
        </p>
      )}
    </AuthLayout>
  );
}
