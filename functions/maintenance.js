// Sólo tareas creadas por el servidor. Nunca recorrer el bucket.
export async function reconcile(db, bucket, now) {
  const jobs = await db.collection('mediaJobs').where('after', '<=', now).limit(5).get()
  let cleaned = 0
  for (const job of jobs.docs) {
    const { target, paths } = job.data()
    if (!/^(properties|seller-leads)\/[a-zA-Z0-9_-]+$/.test(target)) continue
    const ref = db.doc(target)
    const owner = await ref.get()
    if (!owner.exists) continue
    const home = ref.parent.id === 'properties'
    const used = owner.get(home ? 'photos' : 'fotoPaths')
    if (!Array.isArray(used)) continue
    const prefix = (home ? 'inventory/' : 'seller-photos/') + ref.id + '/'
    for (const path of paths) {
      if (
        !path.startsWith(prefix) ||
        !/^[-\w]+\.jpg$/.test(path.slice(prefix.length)) ||
        used.includes(path)
      )
        continue
      // No se reutilizan rutas antiguas. Los reemplazos siempre tienen UUID nuevo.
      await bucket.file(path).delete({ ignoreNotFound: true })
      cleaned++
    }
    await job.ref.delete()
  }
  // Los compradores originales y la auditoría se conservan.
  let expired = 0
  for (const [collection, key, before] of [
    ['requests', 'confirmedAt', now - 30 * 86400000],
    ['usage', 'expiresAt', new Date(now)],
  ]) {
    const docs = await db.collection(collection).where(key, '<', before).limit(40).get()
    for (const d of docs.docs) {
      await d.ref.delete({ lastUpdateTime: d.updateTime })
      expired++
    }
  }
  return { cleaned, expired }
}
