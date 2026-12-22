import { defaultBlockSpecs } from '@blocknote/core'

const table = defaultBlockSpecs.table
const propSchema = { ...table.config.propSchema, fillSpace: { default: false } }

// Pertahankan NodeView bawaan agar lebar kolom, drag, dan seleksi sel tetap dikelola BlockNote.
const node = table.implementation.node.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      fillSpace: {
        default: false,
        parseHTML: element => element.getAttribute('data-fill-space') === 'true',
        renderHTML: attrs => ({ 'data-fill-space': String(attrs.fillSpace) }),
      },
    }
  },
  addNodeView() {
    // Schema BlockNote mewariskan konfigurasi ini lagi ketika memberi prioritas pada node.
    const render = table.implementation.node.config.addNodeView?.call(this)
    if (!render) return null
    return props => {
      const view = render(props)
      const root = view.dom as HTMLElement
      const modes = document.createElement('div')
      modes.className = 'note-table-modes'
      modes.contentEditable = 'false'
      modes.setAttribute('role', 'group')
      modes.setAttribute('aria-label', 'Lebar tabel')

      function modeButton(label: string, fill: boolean) {
        const button = document.createElement('button')
        button.type = 'button'
        button.textContent = label
        button.onmousedown = event => event.preventDefault()
        button.onclick = () => {
          const pos = props.getPos()
          if (pos === undefined || !props.editor.isEditable) return
          const { state, dispatch } = props.view
          if (state.doc.nodeAt(pos)?.attrs.fillSpace === fill) return
          dispatch(state.tr.setNodeAttribute(pos, 'fillSpace', fill))
        }
        modes.append(button)
        return button
      }
      const compact = modeButton('Compact', false)
      const fillSpace = modeButton('Fill space', true)
      root.append(modes)

      function sync(fill: boolean) {
        root.dataset.fillSpace = String(fill)
        compact.setAttribute('aria-pressed', String(!fill))
        fillSpace.setAttribute('aria-pressed', String(fill))
      }
      sync(props.node.attrs.fillSpace)
      const update = view.update?.bind(view)
      view.update = (node, decorations, inner) => {
        if (!update?.(node, decorations, inner)) return false
        sync(node.attrs.fillSpace)
        return true
      }
      return view
    }
  },
})

export const noteTable = {
  ...table,
  config: { ...table.config, propSchema },
  implementation: { ...table.implementation, node },
}
