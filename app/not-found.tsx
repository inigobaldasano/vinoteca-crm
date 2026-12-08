import Link from "next/link";

export default function NotFound() {
  return (
    <div className="py-16 text-center">
      <h1 className="text-2xl font-semibold">Not found</h1>
      <p className="mt-2 text-stone-600">That contact or page does not exist.</p>
      <Link href="/contacts" className="mt-4 inline-block text-wine-700 underline">Back to contacts</Link>
    </div>
  );
}
