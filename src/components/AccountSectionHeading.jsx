export default function AccountSectionHeading({ title, description, children, className = "account-section-heading" }) {
  return (
    <header className={className}>
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {children}
    </header>
  );
}
