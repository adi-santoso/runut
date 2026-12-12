import { en } from '@blocknote/core/locales'

const text = 'Teks'
const structure = 'Susunan'
const media = 'Media'
const slashItem = (title: string, subtext: string, group: string, aliases: string[]) => ({ title, subtext, group, aliases })
const tooltip = (label: string) => ({ tooltip: label })
const mediaLabels = (label: string) => ({
  image: `${label} gambar`,
  video: `${label} video`,
  audio: `${label} audio`,
  file: `${label} file`,
})

export const noteEditorId: typeof en = {
  ...en,
  locale: 'id',
  emoji_picker: { search: 'Cari emoji', search_no_results: 'Emoji tidak ditemukan', loading: 'Memuat emoji…' },
  slash_menu: {
    ...en.slash_menu,
    heading: slashItem('Judul 1', 'Judul bagian utama', text, ['judul', 'heading', 'h1']),
    heading_2: slashItem('Judul 2', 'Subjudul bagian', text, ['subjudul', 'subheading', 'heading 2', 'h2']),
    heading_3: slashItem('Judul 3', 'Judul bagian kecil', text, ['subjudul', 'subheading', 'heading 3', 'h3']),
    heading_4: slashItem('Judul 4', 'Judul tingkat empat', text, ['judul', 'heading 4', 'h4']),
    heading_5: slashItem('Judul 5', 'Judul tingkat lima', text, ['judul', 'heading 5', 'h5']),
    heading_6: slashItem('Judul 6', 'Judul tingkat enam', text, ['judul', 'heading 6', 'h6']),
    toggle_heading: slashItem('Judul 1 lipat', 'Judul utama dengan isi yang bisa dilipat', text, ['lipat', 'toggle heading', 'h1']),
    toggle_heading_2: slashItem('Judul 2 lipat', 'Subjudul dengan isi yang bisa dilipat', text, ['lipat', 'toggle heading', 'h2']),
    toggle_heading_3: slashItem('Judul 3 lipat', 'Judul kecil dengan isi yang bisa dilipat', text, ['lipat', 'toggle heading', 'h3']),
    paragraph: slashItem('Paragraf', 'Teks biasa', text, ['paragraf', 'teks', 'paragraph', 'text']),
    bullet_list: slashItem('Daftar berpoin', 'Daftar dengan penanda bulat', text, ['poin', 'bullet', 'list']),
    numbered_list: slashItem('Daftar bernomor', 'Daftar yang mengikuti urutan', text, ['nomor', 'numbered', 'ordered list']),
    check_list: slashItem('Checklist', 'Daftar dengan kotak centang', text, ['centang', 'tugas', 'todo', 'task list', 'checkbox']),
    toggle_list: slashItem('Daftar lipat', 'Tampilkan atau sembunyikan blok di dalamnya', text, ['toggle', 'runtun', 'collapse']),
    quote: slashItem('Kutipan', 'Sorot teks yang dikutip', text, ['kutipan', 'quote', 'blockquote']),
    code_block: slashItem('Blok kode', 'Tulis kode dengan spasi yang dipertahankan', text, ['kode', 'code', 'snippet']),
    table: slashItem('Tabel', 'Susun isi dalam baris dan kolom', structure, ['table', 'kolom', 'baris']),
    divider: slashItem('Pemisah', 'Pisahkan bagian dengan garis', structure, ['pemisah', 'garis', 'divider', 'horizontal rule']),
    image: slashItem('Gambar', 'Sisipkan gambar dari tautan', media, ['gambar', 'foto', 'image', 'picture']),
    video: slashItem('Video', 'Sisipkan video', media, ['video', 'film']),
    audio: slashItem('Audio', 'Sisipkan audio', media, ['audio', 'suara']),
    file: slashItem('File', 'Sisipkan lampiran', media, ['file', 'berkas', 'attachment']),
    emoji: slashItem('Emoji', 'Sisipkan emoji', text, ['emoji', 'emotikon']),
  },
  placeholders: {
    ...en.placeholders,
    default: "Ketik '/' untuk perintah",
    heading: 'Judul',
    toggleListItem: 'Daftar lipat',
    bulletListItem: 'Daftar',
    numberedListItem: 'Daftar',
    checkListItem: 'Checklist',
  },
  file_blocks: { add_button_text: { image: 'Tambah gambar', video: 'Tambah video', audio: 'Tambah audio', file: 'Tambah file' } },
  toggle_blocks: { add_block_button: 'Tambah blok', toggle_button: 'Buka atau tutup isi' },
  code_block: { add_source_button_text: 'Tambah kode', ok_button_text: 'Selesai' },
  side_menu: { add_block_label: 'Tambah blok', drag_handle_label: 'Aksi blok' },
  drag_handle: {
    delete_menuitem: 'Hapus blok',
    colors_menuitem: 'Warna',
    header_row_menuitem: 'Baris judul',
    header_column_menuitem: 'Kolom judul',
  },
  table_handle: {
    delete_column_menuitem: 'Hapus kolom', delete_row_menuitem: 'Hapus baris',
    add_left_menuitem: 'Tambah kolom di kiri', add_right_menuitem: 'Tambah kolom di kanan',
    add_above_menuitem: 'Tambah baris di atas', add_below_menuitem: 'Tambah baris di bawah',
    split_cell_menuitem: 'Pisahkan sel', merge_cells_menuitem: 'Gabungkan sel', background_color_menuitem: 'Warna latar',
  },
  suggestion_menu: { no_items_title: 'Perintah tidak ditemukan' },
  color_picker: {
    text_title: 'Warna teks', background_title: 'Warna latar',
    colors: {
      default: 'Bawaan', gray: 'Abu-abu', brown: 'Cokelat', red: 'Merah', orange: 'Jingga',
      yellow: 'Kuning', green: 'Hijau', blue: 'Biru', purple: 'Ungu', pink: 'Merah muda',
    },
  },
  formatting_toolbar: {
    bold: { ...en.formatting_toolbar.bold, ...tooltip('Tebal') },
    italic: { ...en.formatting_toolbar.italic, ...tooltip('Miring') },
    underline: { ...en.formatting_toolbar.underline, ...tooltip('Garis bawah') },
    strike: { ...en.formatting_toolbar.strike, ...tooltip('Coret') },
    code: { ...en.formatting_toolbar.code, ...tooltip('Kode sebaris') },
    colors: tooltip('Warna'),
    link: { ...en.formatting_toolbar.link, ...tooltip('Sisipkan tautan') },
    file_caption: { tooltip: 'Ubah keterangan', input_placeholder: 'Keterangan' },
    file_replace: { tooltip: mediaLabels('Ganti') },
    file_rename: { tooltip: mediaLabels('Ganti nama'), input_placeholder: mediaLabels('Nama baru untuk') },
    file_download: { tooltip: mediaLabels('Unduh') },
    file_delete: { tooltip: mediaLabels('Hapus') },
    file_preview_toggle: tooltip('Tampilkan atau sembunyikan pratinjau'),
    nest: { ...en.formatting_toolbar.nest, ...tooltip('Tambah inden') },
    unnest: { ...en.formatting_toolbar.unnest, ...tooltip('Kurangi inden') },
    align_left: tooltip('Rata kiri'),
    align_center: tooltip('Rata tengah'),
    align_right: tooltip('Rata kanan'),
    align_justify: tooltip('Rata kiri dan kanan'),
    table_cell_merge: tooltip('Gabungkan sel'),
    comment: tooltip('Tambah komentar'),
  },
  file_panel: {
    upload: { title: 'Unggah', file_placeholder: mediaLabels('Pilih'), upload_error: 'Unggahan gagal.' },
    embed: { title: 'Tautan', embed_button: mediaLabels('Sisipkan'), url_placeholder: 'Tempel URL' },
  },
  link_toolbar: {
    delete: tooltip('Hapus tautan'),
    edit: { text: 'Ubah tautan', tooltip: 'Ubah tautan' },
    open: tooltip('Buka tautan'),
    form: { title_placeholder: 'Teks tautan', url_placeholder: 'URL' },
  },
}

const slashKeys = [
  'paragraph', 'heading', 'heading_2', 'heading_3', 'bullet_list', 'numbered_list', 'check_list',
  'toggle_list', 'quote', 'code_block', 'table', 'divider', 'image', 'file',
] as const

export const noteSlashTitles = new Set(slashKeys.map((key) => noteEditorId.slash_menu[key].title))
