"use client";
export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="wrap py-20 text-center">
      <h1 className="h2">Maaf, berlaku ralat · Sorry, something went wrong</h1>
      <button onClick={reset} className="btn mt-6">Cuba lagi · Try again</button>
    </div>
  );
}
