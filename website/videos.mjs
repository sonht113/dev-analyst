export const inspectorDemo = {
  id: 'inspector-demo',
  label: 'Tìm mã nguồn',
  title: 'Vì sao nút Lưu bị khóa?',
  duration: 32,
  chapters: [
    [0, 'Thử nút Lưu'],
    [9.2, 'Ghim phần tử'],
    [17.55, 'Xem mã'],
    [26.45, 'Kiểm chứng'],
  ],
  description:
    'Theo dõi nút <span lang="ja">保存</span> (Lưu) từ lần bấm thứ tư đến lần thứ năm. Demo dùng <a href="{{base}}guide/inspector/#ide">tab Nghiệp vụ</a> với AI tắt.',
};

export const aiEditDemo = {
  id: 'ai-edit-demo',
  label: 'Sửa với AI',
  title: 'Đổi tiêu đề một thẻ với AI',
  duration: 36,
  chapters: [
    [0, 'Chọn thẻ'],
    [5, 'Chọn prop'],
    [18.1, 'Duyệt diff'],
    [31.25, 'Hoàn tác'],
  ],
  description:
    'Xem cách đổi riêng tiêu đề <span lang="ja">注文総数</span> thành “Tổng đơn hàng” với Claude Code. Bản quay đã rút gọn thời gian chờ. <a href="{{base}}guide/inspector/#sua-voi-ai">Hướng dẫn bật Sửa với AI</a>.',
};

export function videoTrigger({ id, label, duration }) {
  return `<a class="video-trigger" href="{{base}}assets/${id}.mp4" data-video-trigger="${id}" aria-label="Xem video ${label}, ${duration} giây"><span aria-hidden="true">▶</span> ${label} · ${duration} giây</a>`;
}

export function videoDialog({ id, title, description, chapters }) {
  return `<dialog class="video-dialog" id="${id}" data-video-dialog aria-labelledby="${id}-title">
    <div class="video-heading">
      <div><p>REACT + VITE · BETA.8</p><h2 id="${id}-title">${title}</h2></div>
      <form method="dialog"><button class="close-button" aria-label="Đóng video" autofocus>×</button></form>
    </div>
    <video controls playsinline muted preload="none" width="1920" height="1080" poster="{{base}}assets/${id}.webp" aria-labelledby="${id}-title" aria-describedby="${id}-description">
      <source src="{{base}}assets/${id}.mp4" type="video/mp4">
      <track src="{{base}}assets/${id}.vi.vtt" kind="captions" srclang="vi" label="Tiếng Việt">
      <a href="{{base}}assets/${id}.mp4">Mở video MP4</a>
    </video>
    <div class="video-chapters" role="group" aria-label="Chuyển đến đoạn video">
      ${chapters.map(([time, label]) => `<button type="button" data-video-time="${time}"><span>${Math.floor(time / 60)}:${String(Math.floor(time % 60)).padStart(2, '0')}</span> ${label}</button>`).join('')}
    </div>
    <p class="video-description" id="${id}-description">${description}</p>
  </dialog>`;
}
