export function Soon({ title, stage }: { title: string; stage?: string }) {
  return (
    <div className="card mx-auto mt-10 max-w-lg p-8 text-center">
      <h1 className="text-xl font-semibold">{title}</h1>
      <p className="mt-2 text-sm text-muted">
        {stage ? `Halaman ini dibangun di tahap ${stage}.` : 'Alamat ini tidak ditemukan.'}
      </p>
    </div>
  )
}
