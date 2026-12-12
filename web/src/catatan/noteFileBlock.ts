import { defaultBlockSpecs, type BlockSpec } from '@blocknote/core'

const base = defaultBlockSpecs.file
const propSchema = { ...base.config.propSchema, uploadSize: { default: 0 } }
type FileBlock = BlockSpec<'file', typeof propSchema, 'none'>

// Gunakan renderer file bawaan agar parser, slash menu, dan pengeditan lampiran tetap sama.
const implementation = base.implementation as FileBlock['implementation']
const renderFile = implementation.render!

export const noteFileBlock: FileBlock = {
  ...base,
  config: { ...base.config, propSchema },
  implementation: {
    ...implementation,
    render(block, editor) {
      const result = renderFile.call(this, block, editor)
      const url = block.props.url
      if (!url.startsWith('/api/v1/uploads/')) return result
      const card = result.dom.querySelector('.bn-file-name-with-icon')
      if (!card) return result

      if (block.props.uploadSize > 0) {
        const details = document.createElement('span')
        const bytes = block.props.uploadSize
        const size = bytes >= 1024 * 1024 ? bytes / (1024 * 1024) : bytes / 1024
        details.className = 'note-file-size'
        details.textContent = bytes < 1024 ? bytes + ' B' :
          new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 }).format(size) + (bytes >= 1024 * 1024 ? ' MB' : ' KB')
        card.append(details)
      }

      const download = document.createElement('a')
      download.className = 'note-file-download'
      download.href = url
      download.download = block.props.name
      download.textContent = 'Unduh'
      download.setAttribute('aria-label', 'Unduh ' + (block.props.name || 'lampiran'))
      download.addEventListener('click', (event) => event.stopPropagation())
      card.append(download)
      return result
    },
  },
}
