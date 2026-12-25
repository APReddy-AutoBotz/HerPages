"use client";

export default function Problem({ reset }: { reset: () => void }) {
  return (
    <div className="reading">
      <h1>This page could not be loaded</h1>
      <p>The service may be busy. Nothing you did was lost by this page; try it again in a moment.</p>
      <p><button className="button" onClick={reset}>Try again</button></p>
    </div>
  );
}
