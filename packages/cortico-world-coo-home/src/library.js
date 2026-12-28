// Each bookmark is a count of completed chapters. Merely opening the bookshelf
// or starting an activity never advances it.
export const BOOKS = [
  {
    id: 'last-tram',
    title: '《末班车的窗灯》',
    chapters: [
      {
        title: '站台上的空座',
        text: '检票员把长椅擦干了一半。末班车开进站时，一只猫正好挑中了那一半。',
      },
      { title: '借伞', text: '伞架上多了一把透明伞。伞柄系着车票，背面写着：明天第一班车还你。' },
      {
        title: '头班车',
        text: '清早，伞回到了原处。检票员翻过那张票，背面又添了一行字：雨停前赶到了，谢谢。',
      },
    ],
  },
  {
    id: 'tea-notes',
    title: '《一盏茶的时间》',
    chapters: [
      {
        title: '试杯',
        text: '同一壶煎茶，白杯里是浅绿，青杯里却近乎透明。店主把两只杯子留在了同一张桌上。',
      },
      {
        title: '慢半拍',
        text: '雨点打在铜壶盖上。学徒把水留了一会儿才倒进茶叶，第二杯的苦味果然淡了。',
      },
      {
        title: '收店以后',
        text: '最后一盏茶分给了扫地的人。两人坐在门槛上，等屋檐那一道水线断开。',
      },
    ],
  },
  {
    id: 'balcony-seeds',
    title: '《阳台的种子信》',
    chapters: [
      { title: '信封', text: '邻居寄来六粒种子，信封上只写了「记得留一颗」。我把那一颗放回抽屉。' },
      {
        title: '第一根卷须',
        text: '黄瓜苗没找到竹竿，却绕上了晒衣绳。傍晚我挪了花盆，留着那圈小小的弯。',
      },
      {
        title: '回信',
        text: '收下第一根黄瓜那天，我给邻居写了信。抽屉里那颗种子，跟着信去了另一扇窗。',
      },
    ],
  },
];
export const findBook = id => BOOKS.find(book => book.id === id);
export function normalizeLibrary(value) {
  if (value === undefined) return { selected: null, marks: {} };
  if (
    !value ||
    typeof value !== 'object' ||
    (value.selected !== null && !findBook(value.selected)) ||
    !value.marks ||
    typeof value.marks !== 'object' ||
    Array.isArray(value.marks)
  )
    throw Error('Invalid bookshelf.');
  const marks = {};
  for (const [id, mark] of Object.entries(value.marks)) {
    const book = findBook(id);
    if (
      !book ||
      !Number.isInteger(mark?.count) ||
      mark.count < 0 ||
      mark.count > book.chapters.length ||
      typeof mark.finished !== 'boolean' ||
      (mark.count === book.chapters.length && !mark.finished)
    )
      throw Error('Invalid bookmark.');
    marks[id] = { count: mark.count, finished: mark.finished };
  }
  return { selected: value.selected, marks };
}
export function nextChapter(library, requested) {
  const unread = book => (library.marks[book.id]?.count ?? 0) < book.chapters.length;
  const preferred = findBook(library.selected);
  const book =
    findBook(requested) ??
    (preferred && unread(preferred) ? preferred : (BOOKS.find(unread) ?? preferred ?? BOOKS[0]));
  const count = library.marks[book.id]?.count ?? 0;
  return { bookId: book.id, chapter: count % book.chapters.length };
}
export function completeChapter(library, reading) {
  const book = findBook(reading.bookId),
    chapter = book.chapters[reading.chapter];
  if (nextChapter(library, book.id).chapter !== reading.chapter) return null;
  const previous = library.marks[book.id],
    count = reading.chapter + 1,
    finished = count === book.chapters.length;
  library.selected = book.id;
  library.marks[book.id] = { count, finished: finished || !!previous?.finished };
  const firstFinish = finished && !previous?.finished;
  const title = firstFinish
    ? '读完了' + book.title + '。最后一章是〈' + chapter.title + '〉'
    : '读了' + book.title + '的〈' + chapter.title + '〉';
  return { kind: firstFinish ? 'book' : 'chapter', text: title + '。' + chapter.text };
}
