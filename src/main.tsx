async function start() {
  if (location.pathname === '/invitacion') {
    await import('./join')
    return
  }
  if (location.pathname === '/equipo') {
    await import('./team')
    return
  }
  if (/^\/admin(?:\/|$)/.test(location.pathname)) {
    const { session } = await import('./lib/api')
    const member = await session().catch(() => null)
    if (member?.role === 'admin') {
      await import('./admin')
      return
    }
    location.replace('/asesores')
    return
  }
  await import('./portal/main.js')
}
start().catch(() => {
  document.getElementById('root')!.textContent = 'No se pudo abrir Viva Casa. Recarga la página.'
})
