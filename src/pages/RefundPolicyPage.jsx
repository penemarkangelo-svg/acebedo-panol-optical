import { useEffect } from "react";
import { Link } from "react-router-dom";
import Footer from "../components/Footer";
import Header from "../components/Header";

export default function RefundPolicyPage() {
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);

  return (
    <>
      <Header />
      <main className="acebedo-page">
        <article className="acebedo-container max-w-3xl py-12 sm:py-16" aria-labelledby="refund-policy-title">
          <header className="mb-7 space-y-3">
            <h1 className="acebedo-heading" id="refund-policy-title">Returns and refunds</h1>
            <p className="acebedo-text">For online purchases from Acebedo Panol Optical.</p>
          </header>

          <div className="acebedo-card divide-y divide-[var(--acebedo-border)] px-5 sm:px-8">
            <section className="space-y-3 py-6" aria-labelledby="return-eligibility">
              <h2 className="acebedo-heading-sm" id="return-eligibility">When to ask for help</h2>
              <p className="acebedo-text">
                Contact the clinic if your order is defective, damaged on arrival, lost through no fault of yours,
                different from what you ordered, or fails to meet its warranty. Depending on the issue, you may
                be entitled to repair, replacement, a refund, or another remedy under Philippine law.
              </p>
              <p className="acebedo-text">
                Statutory remedies also apply to prescription eyewear and other eligible items. A change of
                mind by itself does not create a statutory right to a refund or exchange.
              </p>
            </section>

            <section className="space-y-3 py-6" aria-labelledby="return-request">
              <h2 className="acebedo-heading-sm" id="return-request">How to request a refund</h2>
              <ol className="acebedo-text list-decimal space-y-2 pl-5">
                <li>Open <Link className="underline underline-offset-4" to="/orders">Orders</Link> and find your order reference, or have your receipt ready.</li>
                <li>
                  For an eligible PayPal order, open the order details and choose <strong>Request a refund</strong>.
                  Describe what happened, which items are affected, and the outcome you’re asking for.
                  For other purchases, or if the form is unavailable, report the issue directly to the clinic.
                </li>
                <li>Keep the affected items while the clinic reviews your request. The clinic will explain the available remedy and how to return the items if a return is needed.</li>
              </ol>
              <p className="acebedo-text">
                You can visit Acebedo Panol Optical at CV36+C68, General Trias Drive, Rosario, Cavite 4106.
                The <a className="underline underline-offset-4" href="#store-location">store map</a> is below.
              </p>
            </section>

            <section className="space-y-3 py-6" aria-labelledby="return-resolution">
              <h2 className="acebedo-heading-sm" id="return-resolution">Returns and refund decisions</h2>
              <p className="acebedo-text">
                If an item must be returned for a statutory replacement or refund, the clinic will arrange
                the return at no cost to you. You can track an online request in Order Details. The clinic will
                confirm the outcome and any refund amount. Approved in-app PayPal refunds go through the original payment.
              </p>
            </section>

            <section className="space-y-3 py-6" aria-labelledby="return-complaints">
              <h2 className="acebedo-heading-sm" id="return-complaints">If your complaint remains unresolved</h2>
              <p className="acebedo-text">
                Raise the issue with the clinic first. Under the Internet Transactions Act, the internal
                complaint process is considered exhausted if the complaint remains unresolved seven
                calendar days after filing. You can then seek help from the Department of Trade and Industry.
              </p>
              <p className="acebedo-text-secondary flex flex-wrap gap-x-5 gap-y-1">
                <a className="underline underline-offset-4" href="https://lawphil.net/statutes/repacts/ra2023/ra_11967_2023.html">Internet Transactions Act</a>
                <a className="underline underline-offset-4" href="https://fairtrade.dti.gov.ph/services/complaints-handling/">DTI complaints assistance</a>
              </p>
            </section>
          </div>
        </article>
      </main>
      <Footer />
    </>
  );
}
