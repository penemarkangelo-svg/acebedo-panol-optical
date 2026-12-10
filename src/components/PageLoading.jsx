export default function PageLoading() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--acebedo-background)]" role="status">
      <div className="text-center">
        <span
          className="mx-auto block h-8 w-8 rounded-full border-4 border-[#D32F2F] border-t-transparent motion-safe:animate-spin"
          aria-hidden="true"
        />
        <p className="mt-2 text-gray-600">Loading...</p>
      </div>
    </div>
  );
}
