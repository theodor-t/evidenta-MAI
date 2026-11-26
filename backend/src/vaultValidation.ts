import { z } from 'zod'

export const websiteUrlSchema = z.string().trim().min(1).max(2048).transform((input, context) => {
  const explicitScheme = /^[a-z][a-z\d+.-]*:/i.test(input)
  if (explicitScheme && !/^https?:\/\//i.test(input)) {
    context.addIssue({ code: 'custom', message: 'Adresa trebuie să folosească HTTP sau HTTPS' })
    return z.NEVER
  }
  const normalized = explicitScheme ? input : `https://${input}`
  try {
    const url = new URL(normalized)
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password) {
      context.addIssue({ code: 'custom', message: 'Introduceți o adresă HTTP sau HTTPS validă' })
      return z.NEVER
    }
    return url.toString()
  } catch {
    context.addIssue({ code: 'custom', message: 'Introduceți o adresă HTTP sau HTTPS validă' })
    return z.NEVER
  }
})
