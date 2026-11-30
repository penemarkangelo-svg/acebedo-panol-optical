import { Link } from "react-router-dom";
import "../styles/AccountMessage.css";

export default function AccountMessage({ title, description, actionLabel, to, onAction, onRetry }) {
  return (
    <div className="account-message">
      <div role={onRetry ? "alert" : undefined}>
        <h2>{title}</h2>
        <p>{description || "Check your connection and try again."}</p>
      </div>
      {onRetry ? (
        <button type="button" onClick={onRetry}>Try again</button>
      ) : to ? (
        <Link to={to}>{actionLabel}</Link>
      ) : onAction && (
        <button type="button" onClick={onAction}>{actionLabel}</button>
      )}
    </div>
  );
}
