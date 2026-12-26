'use client';
// The bar above a printable page: back, and print / save as PDF. Hidden when printing.
export default function PrintBar({ back, children }) {
  return (
    <div className="print-bar">
      {back && <a className="btn btn-sm" href={back}>← Back</a>}
      <span className="grow">{children}</span>
      <button className="btn btn-sm full t-teal" onClick={() => window.print()}>Print / Save as PDF</button>
    </div>
  );
}
