import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { ApiError } from '@/lib/api'
import { actionError } from './ErrorNotice'

it('会话失效时在新标签页登录，保留原页面上的输入', () => {
  document.body.innerHTML = renderToStaticMarkup(<p>{actionError(new ApiError(401, ''), '网络错误')}</p>)
  expect(document.body.textContent).toContain('登录已失效')
  expect(document.body.textContent).not.toContain('网络错误')
  const link = document.querySelector('a')
  expect(link?.getAttribute('href')).toBe('/login')
  expect(link?.target).toBe('_blank')
})

it('其他错误保留调用处的提示', () => {
  expect(actionError(new ApiError(0, ''), '网络错误')).toBe('网络错误')
  expect(actionError(new ApiError(409, ''), '请先结束课次')).toBe('请先结束课次')
})
