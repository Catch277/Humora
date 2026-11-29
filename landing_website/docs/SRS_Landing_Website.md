# ĐẶC TẢ YÊU CẦU PHẦN MỀM (SRS)
## Hệ thống Landing Website – Humora

| Thông tin | Giá trị |
|---|---|
| Dự án | Humora – Nền tảng quản lý nhân sự & ca làm việc |
| Phân hệ | Landing Website (`landing_website`) |
| Phiên bản tài liệu | 1.1 |
| Ngày lập | 29/11/2026 |
| Chuẩn tham chiếu | IEEE 830 / ISO/IEC/IEEE 29148 (rút gọn) |

---

## 1. GIỚI THIỆU

### 1.1 Mục đích
Tài liệu mô tả đầy đủ yêu cầu chức năng và phi chức năng của Landing Website Humora – trang web giới thiệu sản phẩm, công bố bảng giá, thu thập khách hàng tiềm năng (lead) vào Supabase kèm gửi email tự động (đính kèm báo giá PDF), kết nối chế độ dùng thử phần mềm (Trial Sandbox) và mô phỏng thanh toán gói dịch vụ. Tài liệu dành cho nhóm phát triển, kiểm thử, giảng viên hướng dẫn và các bên liên quan.

### 1.2 Phạm vi
Landing Website là ứng dụng web xây dựng trên **Next.js 16 (App Router)** kèm API Route Handler nội bộ (`/api/lead`), gồm các chức năng:
- Giới thiệu sản phẩm Humora (Face ID, GPS/WiFi, xếp & duyệt ca, tính lương, trợ lý AI).
- Bảng giá động tính theo số nhân viên và kỳ hạn gói.
- Biểu mẫu liên hệ đa mục đích (Đặt lịch Demo, Dùng thử phần mềm, Nhận báo giá, Câu hỏi khác) lưu lead vào **Supabase** qua RPC `submit_trial_lead` (chống trùng theo email + chủ đề) và gửi email tự động qua **Nodemailer (Gmail SMTP)**, đính kèm PDF bảng giá khi khách chọn Nhận báo giá.
- Kết nối trực tiếp sang chế độ **Dùng thử phần mềm** (`hr_website/trial`) với không gian dữ liệu mẫu tự khôi phục sau phiên.
- Luồng thanh toán ví MoMo **mô phỏng** (không trừ tiền thật, phục vụ đồ án).
- Các trang pháp lý (Chính sách bảo mật, Điều khoản sử dụng), trang Tính năng, trang Đội ngũ.

**Ngoài phạm vi:** đăng ký/đăng nhập tài khoản chính thức, cấp phát tài khoản trả phí sau thanh toán, tích hợp cổng thanh toán thật, ứng dụng di động và các chức năng quản trị sâu của web quản trị Humora.

### 1.3 Định nghĩa, từ viết tắt
| Thuật ngữ | Ý nghĩa |
|---|---|
| Lead | Khách hàng tiềm năng để lại thông tin qua biểu mẫu |
| CTA | Call To Action – nút kêu gọi hành động |
| Gói (Plan) | Kỳ hạn đăng ký: 1 tháng (`basic`), 3 tháng (`advanced`), 1 năm (`premium`) |
| Bậc quy mô (Tier) | Khoảng số nhân viên quyết định đơn giá |
| MIN_FEE | Phí tối thiểu mỗi kỳ thanh toán = 400.000 ₫ |
| MAX_STANDARD | Ngưỡng nhân viên tối đa áp giá chuẩn = 500 |
| OTP | Mã xác thực một lần (6 chữ số) |
| Honeypot | Ô nhập ẩn dùng để bẫy bot spam |

### 1.4 Tài liệu tham khảo
- `public/docs/Humora_Bang_Quy_Mo_Va_Gia.pdf` – Bảng quy mô và giá (đính kèm tự động trong email báo giá).
- Mã nguồn `landing_website/` (Next.js 16, React 19, Tailwind CSS 4, Nodemailer 10) và `hr_website/supabase/sql/TRIAL_mode.sql`.

---

## 2. MÔ TẢ TỔNG QUAN

### 2.1 Bối cảnh sản phẩm
```mermaid
flowchart LR
  V["Khách truy cập"] --> LW["Landing Website (Next.js App Router)"]
  LW -->|"POST /api/lead"| API["Route Handler (/api/lead)"]
  API -->|"RPC submit_trial_lead"| SB["Supabase (PostgreSQL + RLS)"]
  API -->|"Nodemailer (Gmail SMTP + PDF)"| MAIL["Email nhóm & khách hàng"]
  LW -->|"Chuyển hướng dùng thử"| TRIAL["Humora Web Quản trị (/trial Sandbox)"]
  LW -->|"Mô phỏng"| MM["Luồng thanh toán MoMo giả lập (client-side)"]
```

### 2.2 Sơ đồ trang (Sitemap)
| Route | Mô tả |
|---|---|
| `/` | Trang chủ: Hero, TrustBar, Pricing, PainPoints, Solution, FeatureBento, HowItWorks, Audience, SocialProof, FAQ, FinalCta |
| `/features` | Danh sách tính năng chi tiết |
| `/contact` | Biểu mẫu liên hệ đa ngữ cảnh (tham số `intent`, `plan`, `employees`) |
| `/payment` | Thanh toán MoMo mô phỏng (tham số `plan`, `employees`) |
| `/team` | Giới thiệu đội ngũ (5 thành viên) |
| `/privacy` | Chính sách bảo mật |
| `/terms` | Điều khoản sử dụng |
| `/api/lead` | API Route Handler xử lý lưu lead vào Supabase và gửi email tự động |

### 2.3 Tác nhân (Actors)
| Tác nhân | Mô tả |
|---|---|
| Khách truy cập | Chủ cửa hàng / doanh nghiệp / quản lý nhân sự tìm hiểu sản phẩm, tính giá, dùng thử hoặc gửi yêu cầu |
| Bot spam | Tác nhân tự động gửi biểu mẫu – cần bị chặn bằng honeypot |
| Quản trị nội dung | Thành viên nhóm cập nhật giá, thông tin liên hệ, pháp lý, tệp PDF báo giá qua mã nguồn/biến môi trường |
| Supabase & Gmail SMTP | Hệ thống lưu trữ `trial_leads` qua RPC và gửi email thông báo/xác nhận tự động |

### 2.4 Sơ đồ Use Case
```mermaid
flowchart LR
  A(["Khách truy cập"])
  A --> UC1["UC01 Xem giới thiệu sản phẩm"]
  A --> UC2["UC02 Tính giá theo số nhân viên"]
  A --> UC3["UC03 Xem bảng giá đầy đủ"]
  A --> UC4["UC04 Gửi yêu cầu liên hệ"]
  A --> UC5["UC05 Thanh toán MoMo mô phỏng"]
  A --> UC6["UC06 Xem FAQ"]
  A --> UC7["UC07 Xem trang pháp lý / đội ngũ / tính năng"]
  UC2 -.->|"extend: > 500 NV"| UC4
  UC2 -.->|"extend: Thanh toán ngay"| UC5
  UC5 -.->|"extend: > 500 NV"| UC4
```

### 2.5 Ràng buộc
- Giao diện pre-render/tối ưu SEO kết hợp Route Handler `/api/lead` chạy phía máy chủ; không lưu thông tin xác thực SMTP ở phía client.
- Bảng `trial_leads` trên Supabase bật RLS, chặn đọc trực tiếp PII và chỉ cho ghi qua RPC `submit_trial_lead` (`SECURITY DEFINER`).
- Ngôn ngữ hiển thị: Tiếng Việt (`lang="vi"`), font hỗ trợ bộ ký tự tiếng Việt.
- Thanh toán chỉ mô phỏng; mọi màn hình liên quan phải ghi rõ "mô phỏng, không trừ tiền thật".
- Định dạng tiền tệ cố định `1.234.567` (không phụ thuộc locale) để SSR và client khớp nhau.

### 2.6 Giả định & phụ thuộc
- Cấu hình biến môi trường Supabase (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`) và đường dẫn dùng thử (`NEXT_PUBLIC_HR_APP_URL`, mặc định `https://system.humoraa.id.vn`).
- Cấu hình biến môi trường Gmail SMTP (`SMTP_USER`, `SMTP_PASS`, `LEAD_NOTIFY_EMAIL`) để kích hoạt tính năng gửi email tự động và đính kèm PDF báo giá.
- Trình duyệt hỗ trợ ES2020+, Clipboard API (cho chức năng sao chép mã giao dịch).

---

## 3. YÊU CẦU CHỨC NĂNG

### 3.1 FR-NAV – Điều hướng chung
| ID | Yêu cầu |
|---|---|
| FR-NAV-01 | Thanh Navbar cố định hiển thị logo (về `/`), liên kết: Tính năng, Giải pháp, Bảng giá, Câu hỏi thường gặp (cuộn tới anchor trên trang chủ). |
| FR-NAV-02 | Navbar có 2 CTA: "Đặt lịch Demo" → `/contact?intent=demo`, "Dùng thử" → `/contact?intent=trial`. |
| FR-NAV-03 | Trên màn hình nhỏ, Navbar thu gọn thành menu hamburger với nhãn "Mở menu"/"Đóng menu". |
| FR-NAV-04 | Footer gồm nhóm "Dịch vụ" (Tính năng, Giải pháp, Cách hoạt động, Bảng giá, FAQ), "Chính sách" (Bảo mật, Điều khoản, Đội ngũ, Liên hệ), "Hỗ trợ khách hàng" (hotline `tel:`, email `mailto:`, website) và liên kết mạng xã hội. |

### 3.2 FR-HOME – Trang chủ giới thiệu (UC01)
| ID | Yêu cầu |
|---|---|
| FR-HOME-01 | Hiển thị Hero với thông điệp chính và 2 CTA (Dùng thử, Đặt lịch Demo). |
| FR-HOME-02 | Hiển thị lần lượt các khối: TrustBar, Pricing, PainPoints (nỗi đau), Solution, FeatureBento (có hiệu ứng đếm số, mô phỏng duyệt ca), HowItWorks, Audience (tab theo đối tượng), SocialProof, FAQ, FinalCta. |
| FR-HOME-03 | Khối Audience cho phép chuyển tab để xem lợi ích theo từng nhóm khách hàng. |

### 3.3 FR-PRICE – Bảng giá & máy tính giá (UC02, UC03)
| ID | Yêu cầu |
|---|---|
| FR-PRICE-01 | Cung cấp thanh trượt chọn số nhân viên từ 1 đến 501, mặc định 30. Nhãn hiển thị "N nhân viên (Quy mô …)". |
| FR-PRICE-02 | Hệ thống xác định bậc quy mô theo bảng ở mục 3.3.1. |
| FR-PRICE-03 | Với N ≤ 500: hiển thị 3 thẻ giá (1 tháng, 3 tháng, 1 năm) gồm đơn giá/người, tổng tiền kỳ, danh sách chức năng (App: Xếp lịch & đăng ký ca, Chấm công, Xem lương, Chat trợ lý AI; Web: Quản lý nhân sự/ca/bảng công, Cấu hình AI). |
| FR-PRICE-04 | Tính tổng: `total = max(đơn giá × N, MIN_FEE)`. Nếu áp phí tối thiểu, hiển thị "Đã áp dụng phí tối thiểu 400.000 ₫/kỳ". |
| FR-PRICE-05 | Với gói 3 tháng/1 năm: tính và hiển thị % tiết kiệm, số tiền tiết kiệm và giá tương đương/tháng so với gói 1 tháng. |
| FR-PRICE-06 | Mỗi thẻ có nút "Thanh toán ngay" → `/payment?plan=<id>&employees=<N>`. |
| FR-PRICE-07 | Với N > 500: thay thẻ giá bằng khối "Liên hệ báo giá riêng" → `/contact?intent=quote&plan=enterprise&employees=<N>`. |
| FR-PRICE-08 | Cung cấp bảng giá đầy đủ dạng thu/mở (`<details>`) liệt kê mọi bậc × gói, kèm dòng "Doanh nghiệp – trên 500 – Liên hệ báo giá riêng". |
| FR-PRICE-09 | Thông báo tóm tắt giá cho trình đọc màn hình qua vùng `aria-live`. |

#### 3.3.1 Bảng giá (₫/người/kỳ)
| Quy mô | Số NV | 1 tháng | 3 tháng | 1 năm |
|---|---|---|---|---|
| Rất nhỏ | 1–10 | 20.000 | 35.000 | 55.000 |
| Nhỏ | 11–50 | 17.500 | 32.000 | 50.000 |
| Vừa | 51–200 | 15.000 | 28.000 | 45.000 |
| Lớn | 201–500 | 13.000 | 25.000 | 40.000 |
| Doanh nghiệp | > 500 | Báo giá riêng | | |

Phí tối thiểu: 400.000 ₫/kỳ.

### 3.4 FR-CONTACT – Biểu mẫu liên hệ, Lưu Lead & Dùng thử (UC04)
| ID | Yêu cầu |
|---|---|
| FR-CT-01 | Biểu mẫu có 4 chủ đề: Đặt lịch Demo (`demo`), Dùng thử phần mềm (`trial`), Nhận báo giá (`quote`), Câu hỏi khác (`other`). Tiêu đề, mô tả, cam kết và nhãn nút gửi thay đổi theo chủ đề. |
| FR-CT-02 | Khởi tạo giá trị từ URL: `intent` → chủ đề (sai/thiếu → `other`), `plan` → gói (chỉ nhận `basic/advanced/premium/enterprise`), `employees` → số NV (1–99999). Khi tham số URL thay đổi, form được khởi tạo lại. |
| FR-CT-03 | Các trường chung: Họ và tên*, Email*, Số điện thoại, Tên doanh nghiệp, Lời nhắn (* bắt buộc). Các trường theo chủ đề: Số NV & Gói (khi khác `other`); Hình thức gặp & Thời gian thuận tiện (`demo`); Số chi nhánh & Chu kỳ thanh toán (`quote`); Chủ đề câu hỏi (`other`, bắt buộc lời nhắn ≥ 5 ký tự). |
| FR-CT-04 | Kiểm tra hợp lệ phía client: tên ≥ 2 ký tự; email bắt buộc và đúng định dạng; SĐT (nếu có) khớp `^[0-9+().\s-]{8,16}$`; số NV 1–5 chữ số; số chi nhánh 1–4 chữ số. Lỗi hiển thị dưới trường và focus vào trường lỗi đầu tiên. |
| FR-CT-05 | Ô số nhân viên tự loại bỏ ký tự không phải số, tối đa 5 chữ số. |
| FR-CT-06 | Hiển thị khối "Bạn đang quan tâm" tóm tắt gói + số NV + giá ước tính; nếu > 500 NV hoặc chọn Doanh nghiệp thì báo "báo giá riêng". |
| FR-CT-07 | Chống spam bằng honeypot `website`: nếu bị điền, giả lập thành công nhưng không gửi dữ liệu. |
| FR-CT-08 | Gửi `POST` JSON tới `/api/lead`. API Route validate phía server, gọi Supabase RPC `submit_trial_lead` lưu vào `trial_leads` (chống trùng theo `lower(email) + topic`), đồng thời gửi email tự động qua Nodemailer (Gmail SMTP): báo về hộp thư nhóm và gửi email xác nhận HTML cho khách (riêng `quote` tự đính kèm file PDF `Humora_Bang_Quy_Mo_Va_Gia.pdf`). |
| FR-CT-09 | Trong lúc gửi: vô hiệu nút, hiển thị spinner và "Đang gửi…". |
| FR-CT-10 | Thành công: với chủ đề `trial`, chuyển hướng thẳng sang không gian dùng thử (`hr_website/trial`). Với `demo`/`quote`/`other`, hiển thị tóm tắt yêu cầu vừa gửi, quy trình 2 bước tiếp theo, nút "Dùng thử phần mềm ngay trong lúc chờ" cùng nút quay về trang chủ/bảng giá hoặc gửi yêu cầu khác. |
| FR-CT-11 | Thất bại: nếu chưa cấu hình biến Supabase (môi trường dev) báo hướng dẫn cấu hình `NEXT_PUBLIC_SUPABASE_URL` & `NEXT_PUBLIC_SUPABASE_ANON_KEY`; các trường hợp khác báo "Chưa gửi được yêu cầu. Vui lòng thử lại sau ít phút." Nếu lỗi SMTP tạm thời, không làm hỏng luồng ghi nhận lead. |
| FR-CT-12 | Hiển thị danh sách cam kết riêng theo từng chủ đề và liên kết Chính sách bảo mật. |
| FR-CT-13 | Thông tin liên hệ (email/hotline/địa chỉ) lấy từ `lib/contact.ts`; trường rỗng thì ẩn. |

### 3.5 FR-PAY – Thanh toán MoMo mô phỏng (UC05)
| ID | Yêu cầu |
|---|---|
| FR-PAY-01 | Khởi tạo gói và số NV từ `?plan=&employees=`; thiếu/sai thì mặc định Gói 1 tháng và ô NV trống. Không bao giờ chuyển sang màn hình lỗi. |
| FR-PAY-02 | Cho phép đổi gói (3 lựa chọn radio) và nhập số NV (chỉ số, tối đa 5 chữ số) ngay trên trang. |
| FR-PAY-03 | Hiển thị số tiền thanh toán = `quote().total`, khớp với thẻ giá; hiển thị bậc quy mô, đơn giá, phí tối thiểu (nếu áp dụng), mức tiết kiệm. |
| FR-PAY-04 | Hiển thị mã QR mô phỏng (lưới 25×25 sinh tất định từ gói, số NV, tổng tiền). |
| FR-PAY-05 | Người dùng nhập SĐT MoMo; hợp lệ khi (bỏ khoảng trắng) khớp `^0\d{9}$`. |
| FR-PAY-06 | Nút thanh toán bị vô hiệu khi chưa có số NV hợp lệ hoặc > 500 NV; khi > 500 hiển thị "Cần báo giá riêng" và liên kết tới `/contact?intent=quote&plan=enterprise`. |
| FR-PAY-07 | Bấm thanh toán hợp lệ → mở hộp thoại xác nhận (modal) gồm số tiền, gói, số NV, người nhận "CÔNG TY TNHH HUMORA", ô OTP 6 số, gợi ý mã thử `123456`, nút Huỷ / Xác nhận. |
| FR-PAY-08 | OTP hợp lệ khi gồm đúng 6 chữ số; sai → báo "Nhập đủ 6 chữ số xác thực." |
| FR-PAY-09 | Xác nhận → màn hình "Đang xử lý giao dịch" khoảng 1,5 giây rồi chuyển sang thành công. |
| FR-PAY-10 | Màn hình thành công hiển thị biên nhận: mã giao dịch (dạng `MM` + 10 ký tự), số tiền, gói, SĐT, thời gian `hh:mm:ss · dd/mm/yyyy`, phương thức "Ví MoMo"; kèm cảnh báo giao dịch mô phỏng. |
| FR-PAY-11 | Cho phép sao chép mã giao dịch (hiển thị "Đã sao chép mã" trong 2 giây) và nút "Thanh toán gói khác" → `/#pricing`. |
| FR-PAY-12 | Hiển thị thông tin hỗ trợ: hotline và email. |

#### Sơ đồ trạng thái thanh toán
```mermaid
stateDiagram-v2
  [*] --> review
  review --> confirm: SĐT hợp lệ và N ≤ 500
  review --> review: Lỗi SĐT / N > 500
  confirm --> review: Huỷ
  confirm --> processing: OTP 6 số hợp lệ
  processing --> success: sau 1,5 giây
  success --> [*]
```

### 3.6 FR-FAQ – Câu hỏi thường gặp (UC06)
| ID | Yêu cầu |
|---|---|
| FR-FAQ-01 | Hiển thị danh sách câu hỏi dạng accordion (mở/đóng từng mục): an toàn dữ liệu khuôn mặt, thiết bị cần thiết, chuyển từ Excel, đổi ca/xin nghỉ, chi phí dùng thử. |
| FR-FAQ-02 | Có liên kết "Liên hệ với chúng tôi" → `/contact`. |

### 3.7 FR-INFO – Trang thông tin (UC07)
| ID | Yêu cầu |
|---|---|
| FR-INFO-01 | `/features`: hiển thị 6 nhóm tính năng – Chấm công (Face ID), GPS & WiFi (BSSID), Hiệu quả làm việc, Tính lương, Quản lý ca, Tác vụ & tin nhắn. |
| FR-INFO-02 | `/team`: giới thiệu 5 thành viên, số liệu tổng quan (5 thành viên, 3 mảng phụ trách, 2 nền tảng) và CTA Đặt lịch Demo. |
| FR-INFO-03 | `/privacy`, `/terms`: hiển thị văn bản pháp lý qua component `LegalDocument`, dùng tên công ty, mã số thuế (ẩn nếu trống), ngày hiệu lực từ `lib/legal.ts`. |

---

## 4. YÊU CẦU DỮ LIỆU

### 4.1 LeadPayload (gửi tới endpoint)
| Trường | Kiểu | Bắt buộc | Ghi chú |
|---|---|---|---|
| topic | string | Có | `demo` / `trial` / `quote` / `other` |
| name | string | Có | ≥ 2 ký tự |
| email | string | Có | Định dạng email |
| phone | string | Không | 8–16 ký tự số/ký hiệu |
| company | string | Không | |
| employees | string | Không | 1–5 chữ số |
| plan | string | Không | `basic` / `advanced` / `premium` / `enterprise` / rỗng |
| message | string | Không | |
| source | `"landing"` | Có | Cố định |

### 4.2 Receipt (chỉ lưu trong bộ nhớ trình duyệt)
`code, phone, at, total, planName, employees` – không được lưu trữ hay gửi đi.

---

## 5. YÊU CẦU GIAO DIỆN NGOÀI

| Loại | Mô tả |
|---|---|
| Giao diện người dùng | Responsive (mobile → desktop), Tailwind CSS, font Plus Jakarta Sans + Inter, màu chủ đạo xanh dương; màu MoMo `#A50064` cho khu thanh toán. |
| Giao diện phần mềm | API nội bộ `POST /api/lead` → Supabase PostgREST RPC `/rest/v1/rpc/submit_trial_lead` và Gmail SMTP (Nodemailer) kèm đính kèm PDF báo giá; liên kết chuyển hướng tới `hr_website/trial`. |
| Giao diện liên lạc | Liên kết `tel:`, `mailto:`, email tự động HTML, mạng xã hội, website `humoraa.id.vn`. |

---

## 6. YÊU CẦU PHI CHỨC NĂNG

| ID | Nhóm | Yêu cầu |
|---|---|---|
| NFR-01 | Hiệu năng | Trang giao diện pre-render tải lần đầu < 3 giây trên 4G; tính giá cập nhật tức thời (< 100 ms) khi kéo thanh trượt; gửi email song song bằng `Promise.all`. |
| NFR-02 | Khả dụng | Giao diện tiếng Việt, thông báo lỗi rõ ràng, có gợi ý (hint) và placeholder ví dụ. |
| NFR-03 | Trợ năng (WCAG 2.1 AA) | Mọi input có `label`; lỗi gắn `aria-invalid`/`aria-describedby`; thông báo dùng `role="alert"`/`aria-live`; modal dùng `role="dialog" aria-modal`; focus chuyển tới tiêu đề thành công; có `focus-visible` outline; tôn trọng `prefers-reduced-motion`. |
| NFR-04 | Responsive | Hiển thị đúng từ 360 px đến ≥ 1440 px. |
| NFR-05 | Bảo mật | Không lộ thông tin SMTP phía client; bảng `trial_leads` bật RLS cấm đọc PII trực tiếp; escape HTML trong nội dung email; honeypot chống bot; không xử lý thông tin thanh toán thật. |
| NFR-06 | Minh bạch | Mọi màn hình thanh toán ghi rõ là mô phỏng, không trừ tiền, không cấp tài khoản. |
| NFR-07 | Nhất quán dữ liệu | Giá trên trang chủ, trang liên hệ và trang thanh toán dùng chung một nguồn (`components/pricing/data.ts`). |
| NFR-08 | Bảo trì | Giá, thông tin liên hệ, thông tin pháp lý tập trung trong `pricing/data.ts`, `lib/contact.ts`, `lib/legal.ts`. TypeScript strict, ESLint. |
| NFR-09 | SEO | Có `title`, `description` metadata; `lang="vi"`; cấu trúc heading hợp lý. |
| NFR-10 | Tương thích | Chrome, Edge, Firefox, Safari bản mới nhất (2 phiên bản gần nhất). |

---

## 7. QUY TẮC NGHIỆP VỤ

| ID | Quy tắc |
|---|---|
| BR-01 | Giá = số NV × đơn giá của bậc quy mô tương ứng với gói. |
| BR-02 | Mỗi kỳ thanh toán tối thiểu 400.000 ₫. |
| BR-03 | Trên 500 NV không thanh toán trực tuyến, chuyển sang báo giá riêng. |
| BR-04 | Ba gói có phạm vi chức năng như nhau, chỉ khác thời hạn. |
| BR-05 | % tiết kiệm = (giá tháng gói 1 tháng − tổng gói / số tháng) / giá tháng gói 1 tháng, làm tròn. |
| BR-06 | Dùng thử phần mềm miễn phí ngay trên trình duyệt với không gian dữ liệu mẫu (không cần thẻ tín dụng, không lưu dữ liệu khi thoát và tự khôi phục trạng thái mẫu). |
| BR-07 | Không lưu trùng lead cùng cặp `(lower(email), topic)` trong `trial_leads`, nhưng khách đã dùng thử vẫn gửi được yêu cầu Demo hoặc Báo giá. |

---

## 8. KỊCH BẢN KIỂM THỬ CHẤP NHẬN (TIÊU BIỂU)

| TC | Bước | Kết quả mong đợi |
|---|---|---|
| TC-01 | Kéo thanh trượt tới 5 NV, xem gói 1 tháng | 5 × 20.000 = 100.000 < 400.000 → tổng 400.000 ₫, hiện ghi chú phí tối thiểu |
| TC-02 | Chọn 30 NV, gói 1 năm | 30 × 50.000 = 1.500.000 ₫; hiện % tiết kiệm so với 12 × 525.000 |
| TC-03 | Kéo tới 501 NV | Ẩn thẻ giá, hiện "Liên hệ báo giá riêng" |
| TC-04 | Mở `/contact?intent=trial&plan=advanced&employees=40` | Chủ đề Dùng thử phần mềm, gói 3 tháng, 40 NV, khối "Bạn đang quan tâm" đúng giá; gửi thành công chuyển sang `hr_website/trial` |
| TC-05 | Gửi form chọn `quote` với email hợp lệ | Lưu vào `trial_leads`, gửi email thông báo nhóm & email xác nhận khách kèm đính kèm `Humora_Bang_Quy_Mo_Va_Gia.pdf` |
| TC-06 | Gửi form thiếu email hoặc chưa cấu hình Supabase (dev) | Báo lỗi cụ thể (focus ô email / hướng dẫn cấu hình biến môi trường), không báo thành công giả |
| TC-07 | Điền ô honeypot và gửi | Hiển thị thành công, không có request mạng |
| TC-08 | `/payment` không tham số | Mặc định gói 1 tháng, ô NV trống, nút bị vô hiệu |
| TC-09 | Nhập SĐT `12345` rồi thanh toán | Lỗi "Nhập số điện thoại MoMo gồm 10 chữ số, bắt đầu bằng 0." |
| TC-10 | SĐT hợp lệ, OTP `123456`, xác nhận | Spinner ~1,5 s → biên nhận có mã `MM…`, số tiền đúng |
| TC-11 | Nhập 600 NV tại trang thanh toán | Nút "Cần báo giá riêng" bị vô hiệu, có liên kết báo giá |

---

## 9. HẠN CHẾ & HƯỚNG PHÁT TRIỂN
- Chưa điền email/hotline/địa chỉ trong `lib/contact.ts` và mã số thuế trong `lib/legal.ts`.
- Thanh toán mô phỏng → cần tích hợp MoMo/VNPay thật với xác thực chữ ký phía server.
- Bổ sung kích hoạt tài khoản tự động sau thanh toán, đa ngôn ngữ (EN), analytics theo dõi chuyển đổi.
