import * as release from './release'
import * as source from './source'
import * as integrity from './integrity'
import * as cdn from './cdn'
import * as public_path from './public_path'
import * as fallback from './fallback'
import * as preload from './preload'
import * as header from './header'
import * as compression from './compression'
import * as redirects from './redirects'
import * as robot from './robot'
import * as sitemap from './sitemap'
import * as monitoring from './monitoring'
import * as rollback2 from './rollback2'
import * as canary from './canary'
import * as version from './version'
import * as test2 from './test2'
import * as handover2 from './handover2'

const DOMAINS = {
  release,
  source,
  integrity,
  cdn,
  public_path,
  fallback,
  preload,
  header,
  compression,
  redirects,
  robot,
  sitemap,
  monitoring,
  rollback2,
  canary,
  version,
  test2,
  handover2,
}

export function domainFor(key: string) {
  const domain = DOMAINS[key as keyof typeof DOMAINS]
  if (!domain) throw new Error(`没有登记名为 ${key} 的本地领域模块`)
  return domain
}
