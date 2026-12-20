import type { TranslationLanguage } from '@devanalyst/core';

/** Local lexical candidates, never claims about application behavior. Original text is never changed. */
const terms: Readonly<Record<string, Readonly<Record<TranslationLanguage, string>>>> = {
  保存: { vi: 'Lưu', en: 'Save' },
  キャンセル: { vi: 'Hủy', en: 'Cancel' },
  取消: { vi: 'Hủy', en: 'Cancel' },
  削除: { vi: 'Xóa', en: 'Delete' },
  編集: { vi: 'Chỉnh sửa', en: 'Edit' },
  検索: { vi: 'Tìm kiếm', en: 'Search' },
  確認: { vi: 'Xác nhận', en: 'Confirm' },
  送信: { vi: 'Gửi', en: 'Submit' },
  登録: { vi: 'Đăng ký', en: 'Register' },
  更新: { vi: 'Cập nhật', en: 'Update' },
  閉じる: { vi: 'Đóng', en: 'Close' },
  戻る: { vi: 'Quay lại', en: 'Back' },
  次へ: { vi: 'Tiếp theo', en: 'Next' },
  前へ: { vi: 'Trước', en: 'Previous' },
  一覧: { vi: 'Danh sách', en: 'List' },
  詳細: { vi: 'Chi tiết', en: 'Details' },
  設定: { vi: 'Cài đặt', en: 'Settings' },
  ログイン: { vi: 'Đăng nhập', en: 'Log in' },
  ログアウト: { vi: 'Đăng xuất', en: 'Log out' },
  追加: { vi: 'Thêm', en: 'Add' },
  作成: { vi: 'Tạo', en: 'Create' },
  表示: { vi: 'Hiển thị', en: 'Show' },
  非表示: { vi: 'Ẩn', en: 'Hide' },
  開く: { vi: 'Mở', en: 'Open' },
  選択: { vi: 'Chọn', en: 'Select' },
  すべて: { vi: 'Tất cả', en: 'All' },
  名前: { vi: 'Tên', en: 'Name' },
  メール: { vi: 'Email', en: 'Email' },
  必須: { vi: 'Bắt buộc', en: 'Required' },
  注文: { vi: 'Đơn hàng', en: 'Order' },
  ユーザー: { vi: 'Người dùng', en: 'User' },
  ダウンロード: { vi: 'Tải xuống', en: 'Download' },
  アップロード: { vi: 'Tải lên', en: 'Upload' },
  読み込み中: { vi: 'Đang tải', en: 'Loading' },
  '読み込み中…': { vi: 'Đang tải…', en: 'Loading…' },
  保存する: { vi: 'Lưu', en: 'Save' },
  変更を保存: { vi: 'Lưu thay đổi', en: 'Save changes' },
};
export function glossaryTranslation(
  original: string,
  language: TranslationLanguage = 'vi',
): string | null {
  const key = original.replace(/\s+/g, ' ').trim();
  return Object.hasOwn(terms, key) ? (terms[key]?.[language] ?? null) : null;
}
export function normalizedOriginal(value: string): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, 512);
}
