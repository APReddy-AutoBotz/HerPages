import Link from "next/link";

export default function NotFound() {
  return (
    <div className="reading">
      <h1>There is nothing here for you to see</h1>
      <p>The page may have moved, been taken down, or belong to someone else.</p>
      <p><Link className="button" href="/">Go to the start</Link></p>
    </div>
  );
}
