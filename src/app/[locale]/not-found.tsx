import Link from "next/link";
export default function NotFound() {
  return (
    <div className="wrap py-20 text-center">
      <p className="serif text-6xl text-gold">404</p>
      <h1 className="h2 mt-2">Halaman tidak dijumpai · Page not found</h1>
      <Link href="/" className="btn mt-6">SEROMA</Link>
    </div>
  );
}
