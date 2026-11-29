"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CONTACT_INFO } from "@/lib/contact";
<<<<<<< HEAD
import { leadIntentOfTopic, submitLead } from "@/lib/lead";
=======
import { getHrTrialUrl, submitLead } from "@/lib/lead";
>>>>>>> 26258e15deed37373d4513598f1bf4856066622e
import { MAX_STANDARD, PLANS, formatVnd, quote } from "@/components/pricing/data";

/* ── Chủ đề liên hệ ───────────────────────────────────────── */
const TOPICS = [
  {
    id: "demo",
    label: "Đặt lịch Demo",
    title: "Đặt lịch gặp Demo sản phẩm",
    subtitle:
      "Để lại thông tin và thời gian thuận tiện, đội ngũ Humora sẽ hẹn gặp trực tiếp hoặc họp online 1-1 để demo sản phẩm theo đúng quy trình vận hành của bạn.",
    submit: "Đặt lịch gặp Demo",
  },
  {
    id: "trial",
    label: "Dùng thử phần mềm",
    title: "Dùng thử phần mềm",
    subtitle:
      "Điền thông tin để vào ngay không gian trải nghiệm với dữ liệu mẫu: xếp lịch làm, nhận chấm công và tính lương. Không cần cài đặt hay thẻ tín dụng.",
    submit: "Bắt đầu dùng thử",
  },
  {
    id: "quote",
    label: "Nhận báo giá",
    title: "Nhận báo giá cho doanh nghiệp của bạn",
    subtitle:
      "Cho biết quy mô nhân sự, số chi nhánh và chu kỳ mong muốn — chúng tôi sẽ gửi bảng báo giá chi tiết và tối ưu nhất qua Email.",
    submit: "Gửi yêu cầu báo giá",
  },
  {
    id: "other",
    label: "Câu hỏi khác",
    title: "Gửi câu hỏi cho Humora",
    subtitle:
      "Thắc mắc về tính năng, bảo mật, hợp tác hoặc cách chuyển dữ liệu từ Excel sang Humora? Đội ngũ của chúng tôi luôn sẵn sàng giải đáp.",
    submit: "Gửi câu hỏi",
  },
] as const;
type Topic = (typeof TOPICS)[number]["id"];

const DEMO_ASSURANCES = [
  "Gặp trực tiếp hoặc họp online 1-1 theo lịch của bạn",
  "Demo sát quy trình xếp ca, chấm công & tính lương thực tế",
  "Tư vấn miễn phí, hỗ trợ giải đáp mọi thắc mắc",
];

const TRIAL_ASSURANCES = [
  "Trải nghiệm ngay với dữ liệu mẫu",
  "Mở sẵn Xếp lịch làm, Nhận chấm công & Tính lương",
  "Không cần thẻ tín dụng, không lưu dữ liệu khi thoát",
];

const QUOTE_ASSURANCES = [
  "Gửi bảng báo giá chi tiết qua Email trong ngày làm việc",
  "Tư vấn gói tối ưu theo số lượng nhân viên & chi nhánh",
  "Hỗ trợ xuất hoá đơn VAT & báo giá riêng cho chuỗi lớn",
];

const OTHER_ASSURANCES = [
  "Phản hồi trực tiếp qua Email/SĐT trong ngày làm việc",
  "Giải đáp rõ ràng về tính năng, bảo mật và cách triển khai",
  "Hỗ trợ chuyển dữ liệu nhân sự từ Excel miễn phí",
];

const PLAN_OPTIONS = [
  { value: "", label: "Chưa chọn" },
  ...PLANS.map((p) => ({ value: p.id as string, label: p.name })),
  { value: "enterprise", label: "Doanh nghiệp (trên 500 nhân viên)" },
];

/* ── Đọc tham số URL ──────────────────────────────────────── */
function parseTopic(v: string | null): Topic {
  return TOPICS.some((t) => t.id === v) ? (v as Topic) : "other";
}
function parsePlan(v: string | null): string {
  return PLAN_OPTIONS.some((o) => o.value && o.value === v) ? (v as string) : "";
}
function parseEmployees(v: string | null): string {
  const n = Number.parseInt(v ?? "", 10);
  return Number.isFinite(n) && n >= 1 && n <= 99999 ? String(n) : "";
}

/* ── Kiểu dáng dùng chung ─────────────────────────────────── */
const inputBase =
  "block w-full rounded-xl border bg-white px-4 py-3 text-base text-ink outline-none transition placeholder:text-slate-400 focus:ring-4";
const inputClass = (error?: string) =>
  `${inputBase} ${error
    ? "border-red-500 focus:border-red-500 focus:ring-red-500/15"
    : "border-slate-300 focus:border-blue-600 focus:ring-blue-600/15"
  }`;

function Field({
  id,
  label,
  optional,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  optional?: boolean;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 flex items-baseline justify-between text-sm font-semibold text-ink">
        {label}
        {optional && <span className="text-xs font-normal text-slate-400">Không bắt buộc</span>}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="mt-1.5 text-sm font-medium text-red-600">
          {error}
        </p>
      ) : (
        hint && (
          <p id={`${id}-hint`} className="mt-1.5 text-sm text-body">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^[0-9+().\s-]{8,16}$/;

type Status = "idle" | "submitting" | "success" | "error";

/* ── Thân trang (giữ state; remount khi URL đổi nhờ key) ──── */
function ContactBody({
  initialTopic,
  initialPlan,
  initialEmployees,
}: {
  initialTopic: Topic;
  initialPlan: string;
  initialEmployees: string;
}) {
  const [topic, setTopic] = useState<Topic>(initialTopic);
  const [plan, setPlan] = useState(initialPlan);
  const [employees, setEmployees] = useState(initialEmployees);
  const [status, setStatus] = useState<Status>("idle");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failMessage, setFailMessage] = useState("");
  const [sentName, setSentName] = useState("");
  const [sentSummary, setSentSummary] = useState<{
    email: string;
    phone: string;
    company: string;
    employees: string;
    planLabel: string;
    meetingFormat: string;
    preferredTime: string;
    branchCount: string;
    billingCycle: string;
    questionCategory: string;
    message: string;
  } | null>(null);
  const successRef = useRef<HTMLHeadingElement>(null);

  const current = TOPICS.find((t) => t.id === topic)!;

  useEffect(() => {
    if (status === "success") successRef.current?.focus();
  }, [status]);

  /* Tóm tắt gói đang quan tâm – đồng bộ với bảng giá */
  const empCount = Number.parseInt(employees, 10);
  const planInfo = PLANS.find((p) => p.id === plan);
  const q = planInfo && Number.isFinite(empCount) && empCount >= 1 ? quote(empCount, planInfo.id) : null;
  const isEnterprise = plan === "enterprise" || (Number.isFinite(empCount) && empCount > MAX_STANDARD);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const get = (k: string) => String(data.get(k) ?? "").trim();

    const name = get("name");
    const email = get("email");
    const phone = get("phone");
    const rawMessage = get("message");
    const branchCount = get("branchCount");

    const next: Record<string, string> = {};
    if (name.length < 2) next.name = "Vui lòng nhập họ và tên.";
    if (!email) next.email = "Vui lòng nhập email.";
    else if (!EMAIL_RE.test(email)) next.email = "Email chưa đúng định dạng.";
    if (phone && !PHONE_RE.test(phone)) next.phone = "Số điện thoại chưa hợp lệ.";
    if (topic !== "other" && employees && !/^\d{1,5}$/.test(employees)) {
      next.employees = "Vui lòng nhập số nguyên.";
    }
    if (topic === "quote" && branchCount && !/^\d{1,4}$/.test(branchCount)) {
      next.branchCount = "Vui lòng nhập số nguyên.";
    }
    if (topic === "other" && rawMessage.length < 5) {
      next.message = "Vui lòng nhập nội dung câu hỏi (tối thiểu 5 ký tự).";
    }

    setErrors(next);
    const firstInvalid = [
      "name",
      "email",
      "phone",
      "employees",
      "branchCount",
      "message",
    ].find((k) => next[k]);
    if (firstInvalid) {
      (form.elements.namedItem(firstInvalid) as HTMLElement | null)?.focus();
      return;
    }

    // Ô bẫy bot: người thật không thấy nên không điền
    if (get("website")) {
      setSentName(name);
      setStatus("success");
      return;
    }

    setStatus("submitting");
    setFailMessage("");
    try {
      const meetingFormat = get("meetingFormat");
      const preferredTime = get("preferredTime");
      const billingCycle = get("billingCycle");
      const questionCategory = get("questionCategory");

      const prefix =
        topic === "demo"
          ? [
            meetingFormat ? `Hình thức: ${meetingFormat}` : "",
            preferredTime ? `Thời gian mong muốn: ${preferredTime}` : "",
          ]
            .filter(Boolean)
            .join(" | ")
          : topic === "quote"
            ? [
              branchCount ? `Số chi nhánh: ${branchCount}` : "",
              billingCycle ? `Chu kỳ thanh toán: ${billingCycle}` : "",
            ]
              .filter(Boolean)
              .join(" | ")
            : topic === "other" && questionCategory
              ? `Chủ đề: ${questionCategory}`
              : "";

      const finalMessage = [prefix, rawMessage].filter(Boolean).join("\n");

      await submitLead({
        intent: leadIntentOfTopic(topic),
        name,
        email,
        phone,
        company: get("company"),
<<<<<<< HEAD
        employees,
        plan,
        message: get("message"),
        // The honeypot travels with the request: `/api/lead` answers "đã nhận" and stores nothing when it
        // is filled, which also covers a script that posts to the route without rendering this form.
        website: get("website"),
=======
        employees: topic === "other" ? "" : employees,
        plan: topic === "other" ? "" : plan,
        message: finalMessage,
        source: "landing",
>>>>>>> 26258e15deed37373d4513598f1bf4856066622e
      });

      // Nếu người dùng chọn "Dùng thử phần mềm", sau khi ghi nhận lead (tự bỏ qua nếu trùng email)
      // sẽ chuyển thẳng sang hr_website để đăng nhập tài khoản dùng thử mặc định.
      if (topic === "trial") {
        window.location.href = getHrTrialUrl();
        return;
      }

      const selectedPlanLabel =
        PLAN_OPTIONS.find((o) => o.value && o.value === plan)?.label ?? "";

      setSentName(name);
      setSentSummary({
        email,
        phone,
        company: get("company"),
        employees: topic === "other" ? "" : employees,
        planLabel: selectedPlanLabel,
        meetingFormat,
        preferredTime,
        branchCount,
        billingCycle,
        questionCategory,
        message: rawMessage,
      });
      setStatus("success");
    } catch (err) {
      setFailMessage(
<<<<<<< HEAD
        err instanceof Error && err.message !== "" && !err.message.startsWith("HTTP_")
          ? err.message
=======
        noEndpoint && process.env.NODE_ENV !== "production"
          ? "Biểu mẫu chưa được kết nối Supabase. Hãy khai báo NEXT_PUBLIC_SUPABASE_URL và NEXT_PUBLIC_SUPABASE_ANON_KEY trong .env.local."
>>>>>>> 26258e15deed37373d4513598f1bf4856066622e
          : "Chưa gửi được yêu cầu. Vui lòng thử lại sau ít phút.",
      );
      setStatus("error");
    }
  }

  const submitting = status === "submitting";

  return (
    <section className="relative isolate overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(55%_45%_at_85%_20%,rgba(37,99,235,0.10),transparent_70%)]"
      />

      <div className="mx-auto grid max-w-7xl items-start gap-12 px-6 pb-24 pt-28 sm:pt-32 lg:grid-cols-[minmax(0,1fr)_minmax(38rem,1.5fr)] lg:gap-8 xl:gap-12">
        {/* ── Cột trái: nội dung theo chủ đề ── */}
        <div className="lg:sticky lg:top-28">
          <h1 className="font-heading text-4xl font-extrabold leading-[1.1] tracking-tight text-ink sm:text-5xl">
            {current.title}
          </h1>
          <p className="mt-5 max-w-lg text-lg leading-relaxed text-body">{current.subtitle}</p>

          <ul className="mt-8 space-y-3">
            {(topic === "trial"
              ? TRIAL_ASSURANCES
              : topic === "demo"
                ? DEMO_ASSURANCES
                : topic === "quote"
                  ? QUOTE_ASSURANCES
                  : OTHER_ASSURANCES
            ).map((item) => (
              <li key={item} className="flex items-center gap-3 font-medium text-ink">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-success/15 text-emerald-700">
                  <svg viewBox="0 0 20 20" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M5 10.5l3.2 3.2L15 7" />
                  </svg>
                </span>
                {item}
              </li>
            ))}
          </ul>

          {(q || (planInfo && isEnterprise) || plan === "enterprise") && (
            <div className="mt-8 max-w-lg rounded-2xl border border-blue-600/15 bg-brand-mist/70 p-5" aria-live="polite">
              <p className="text-sm font-semibold text-blue-700">Bạn đang quan tâm</p>
              {isEnterprise ? (
                <p className="mt-1 text-ink">
                  Doanh nghiệp trên {MAX_STANDARD} nhân viên: chúng tôi sẽ gửi <strong>báo giá riêng</strong>.
                </p>
              ) : (
                q &&
                planInfo && (
                  <p className="mt-1 text-ink">
                    <strong>{planInfo.name}</strong>, {empCount} nhân viên:{" "}
                    <strong className="tabular-nums">
                      khoảng {formatVnd(q.total)} ₫{planInfo.periodSuffix}
                    </strong>
                  </p>
                )
              )}
              <Link
                href="/#pricing"
                className="mt-2 inline-block rounded text-sm font-semibold text-blue-600 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
              >
                Xem lại bảng giá
              </Link>
            </div>
          )}

          {(CONTACT_INFO.email || CONTACT_INFO.phone || CONTACT_INFO.address) && (
            <dl className="mt-10 space-y-4 border-t border-slate-200 pt-8 text-sm">
              {CONTACT_INFO.email && (
                <div>
                  <dt className="font-semibold text-ink">Email</dt>
                  <dd className="mt-0.5"><a className="text-blue-600 hover:underline" href={`mailto:${CONTACT_INFO.email}`}>{CONTACT_INFO.email}</a></dd>
                </div>
              )}
              {CONTACT_INFO.phone && (
                <div>
                  <dt className="font-semibold text-ink">Hotline</dt>
                  <dd className="mt-0.5"><a className="text-blue-600 hover:underline" href={`tel:${CONTACT_INFO.phone.replace(/\s/g, "")}`}>{CONTACT_INFO.phone}</a></dd>
                </div>
              )}
              {CONTACT_INFO.address && (
                <div>
                  <dt className="font-semibold text-ink">Địa chỉ</dt>
                  <dd className="mt-0.5 text-body">{CONTACT_INFO.address}</dd>
                </div>
              )}
            </dl>
          )}
        </div>

        {/* ── Cột phải: biểu mẫu ── */}
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_24px_60px_-24px_rgba(30,58,138,0.25)] sm:p-9">
          {status === "success" ? (
            <div className="py-2">
              <div className="text-center">
                <span className="mx-auto grid size-14 place-items-center rounded-full bg-success/15 text-emerald-700">
                  <svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                </span>
                <h2
                  ref={successRef}
                  tabIndex={-1}
                  className="mt-4 font-heading text-2xl font-extrabold tracking-tight text-ink outline-none"
                >
                  {topic === "demo"
                    ? `Đã ghi nhận lịch hẹn, ${sentName}!`
                    : topic === "quote"
                      ? `Đã nhận yêu cầu báo giá, ${sentName}!`
                      : `Đã nhận câu hỏi của bạn, ${sentName}!`}
                </h2>
                <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-body">
                  {topic === "demo"
                    ? "Thông tin đặt lịch Demo sản phẩm của bạn đã được chuyển tới đội ngũ tư vấn Humora."
                    : topic === "quote"
                      ? "Đội ngũ Humora đang chuẩn bị bảng báo giá chi tiết theo đúng quy mô doanh nghiệp của bạn."
                      : "Đội ngũ hỗ trợ Humora đã nhận được câu hỏi và sẽ phản hồi cho bạn sớm nhất."}
                </p>
              </div>

              {/* Tóm tắt yêu cầu vừa gửi */}
              {sentSummary && (
                <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50/80 p-4 text-sm">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    {topic === "demo"
                      ? "Tóm tắt lịch hẹn vừa gửi"
                      : topic === "quote"
                        ? "Tóm tắt yêu cầu báo giá"
                        : "Tóm tắt câu hỏi đã gửi"}
                  </p>
                  <dl className="mt-3 grid gap-x-4 gap-y-2.5 sm:grid-cols-2">
                    <div>
                      <dt className="text-xs text-slate-500">Người liên hệ</dt>
                      <dd className="font-semibold text-ink">{sentName}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-slate-500">Email</dt>
                      <dd className="break-words font-semibold text-ink">
                        {sentSummary.email}
                      </dd>
                    </div>
                    {sentSummary.phone && (
                      <div>
                        <dt className="text-xs text-slate-500">Số điện thoại</dt>
                        <dd className="font-semibold tabular-nums text-ink">
                          {sentSummary.phone}
                        </dd>
                      </div>
                    )}
                    {sentSummary.company && (
                      <div>
                        <dt className="text-xs text-slate-500">Doanh nghiệp</dt>
                        <dd className="font-semibold text-ink">{sentSummary.company}</dd>
                      </div>
                    )}

                    {topic === "demo" && (
                      <>
                        <div>
                          <dt className="text-xs text-slate-500">Hình thức gặp</dt>
                          <dd className="font-semibold text-ink">
                            {sentSummary.meetingFormat || "Linh hoạt theo sắp xếp"}
                          </dd>
                        </div>
                        <div className="sm:col-span-2">
                          <dt className="text-xs text-slate-500">Thời gian mong muốn</dt>
                          <dd className="font-semibold text-ink">
                            {sentSummary.preferredTime || "Đội ngũ Humora sẽ liên hệ chốt giờ phù hợp"}
                          </dd>
                        </div>
                      </>
                    )}

                    {topic === "quote" && (
                      <>
                        <div>
                          <dt className="text-xs text-slate-500">Quy mô</dt>
                          <dd className="font-semibold text-ink">
                            {[
                              sentSummary.employees ? `${sentSummary.employees} nhân viên` : "",
                              sentSummary.branchCount ? `${sentSummary.branchCount} chi nhánh` : "",
                            ]
                              .filter(Boolean)
                              .join(" · ") || "Sẽ trao đổi thêm khi tư vấn"}
                          </dd>
                        </div>
                        <div className="sm:col-span-2">
                          <dt className="text-xs text-slate-500">Gói &amp; chu kỳ quan tâm</dt>
                          <dd className="font-semibold text-ink">
                            {[
                              sentSummary.planLabel || "Chưa chọn gói cụ thể",
                              sentSummary.billingCycle || "",
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </dd>
                        </div>
                      </>
                    )}

                    {topic === "other" && (
                      <>
                        <div>
                          <dt className="text-xs text-slate-500">Chủ đề</dt>
                          <dd className="font-semibold text-ink">
                            {sentSummary.questionCategory || "Câu hỏi chung"}
                          </dd>
                        </div>
                        {sentSummary.message && (
                          <div className="sm:col-span-2">
                            <dt className="text-xs text-slate-500">Nội dung câu hỏi</dt>
                            <dd className="mt-0.5 whitespace-pre-line font-medium text-ink">
                              {sentSummary.message}
                            </dd>
                          </div>
                        )}
                      </>
                    )}
                  </dl>
                </div>
              )}

              {/* Quy trình 2 bước tiếp theo */}
              <div className="mt-5 rounded-2xl border border-blue-600/15 bg-brand-mist/60 p-4 text-sm">
                <p className="text-xs font-bold uppercase tracking-wider text-blue-700">
                  2 bước tiếp theo
                </p>
                {topic === "demo" ? (
                  <ol className="mt-3 space-y-2.5">
                    <li className="flex items-start gap-3">
                      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-blue-600 text-xs font-bold text-white">
                        1
                      </span>
                      <span className="text-ink">
                        Đội ngũ Humora liên hệ qua SĐT/Email <strong>trong ngày làm việc</strong> để xác nhận giờ gặp thuận tiện nhất.
                      </span>
                    </li>
                    <li className="flex items-start gap-3">
                      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-blue-600 text-xs font-bold text-white">
                        2
                      </span>
                      <span className="text-ink">
                        Gặp trực tiếp hoặc họp online 1-1 để <strong>demo sản phẩm sát quy trình</strong> xếp ca, chấm công &amp; tính lương của bạn.
                      </span>
                    </li>
                  </ol>
                ) : topic === "quote" ? (
                  <ol className="mt-3 space-y-2.5">
                    <li className="flex items-start gap-3">
                      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-blue-600 text-xs font-bold text-white">
                        1
                      </span>
                      <span className="text-ink">
                        Humora gửi <strong>bảng báo giá chi tiết qua Email</strong> trong ngày làm việc (kèm ưu đãi theo chu kỳ &amp; số chi nhánh).
                      </span>
                    </li>
                    <li className="flex items-start gap-3">
                      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-blue-600 text-xs font-bold text-white">
                        2
                      </span>
                      <span className="text-ink">
                        Tư vấn điều chỉnh gói phù hợp nhất và <strong>hỗ trợ thiết lập ban đầu</strong> ngay khi bạn sẵn sàng triển khai.
                      </span>
                    </li>
                  </ol>
                ) : (
                  <ol className="mt-3 space-y-2.5">
                    <li className="flex items-start gap-3">
                      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-blue-600 text-xs font-bold text-white">
                        1
                      </span>
                      <span className="text-ink">
                        Đội ngũ hỗ trợ Humora phản hồi trực tiếp qua <strong>Email / SĐT trong ngày làm việc</strong>.
                      </span>
                    </li>
                    <li className="flex items-start gap-3">
                      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-blue-600 text-xs font-bold text-white">
                        2
                      </span>
                      <span className="text-ink">
                        Nếu cần xem trực quan hơn, chúng tôi luôn sẵn sàng <strong>mở buổi Demo 1-1 miễn phí</strong> cho bạn.
                      </span>
                    </li>
                  </ol>
                )}
              </div>

              {/* Hành động tiếp theo */}
              <div className="mt-6 flex flex-col gap-3">
                <a
                  href={getHrTrialUrl()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-3.5 text-sm font-semibold text-white shadow-[0_10px_24px_-8px_rgba(37,99,235,0.65)] transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                >
                  Dùng thử phần mềm ngay trong lúc chờ
                  <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M4 10h12M11 5l5 5-5 5" />
                  </svg>
                </a>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Link
                    href={topic === "quote" ? "/#pricing" : "/"}
                    className="inline-flex items-center justify-center rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-semibold text-ink transition-colors hover:border-blue-600 hover:bg-brand-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                  >
                    {topic === "quote" ? "Xem lại bảng giá" : "Về trang chủ"}
                  </Link>
                  <button
                    type="button"
                    onClick={() => setStatus("idle")}
                    className="inline-flex items-center justify-center rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-semibold text-ink transition-colors hover:border-blue-600 hover:bg-brand-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                  >
                    {topic === "other" ? "Gửi câu hỏi khác" : "Gửi yêu cầu khác"}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <form onSubmit={onSubmit} noValidate className="space-y-5">
              {/* Chọn chủ đề */}
              <fieldset>
                <legend className="mb-2 text-sm font-semibold text-ink">Bạn cần gì?</legend>
                <div className="grid auto-rows-fr grid-cols-2 gap-2 sm:grid-cols-4">
                  {TOPICS.map((t) => (
                    <label key={t.id} className="cursor-pointer">
                      <input
                        type="radio"
                        name="topic"
                        value={t.id}
                        checked={topic === t.id}
                        onChange={() => setTopic(t.id)}
                        className="peer sr-only"
                      />
                      <span className="flex h-full items-center justify-center whitespace-nowrap rounded-xl border border-slate-300 px-2 py-2.5 text-center text-sm font-semibold text-body transition-colors hover:border-blue-600 peer-checked:border-blue-600 peer-checked:bg-blue-600 peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-blue-600">
                        {t.label}
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <div className="grid gap-5 sm:grid-cols-2">
                <Field id="name" label="Họ và tên" error={errors.name}>
                  <input
                    id="name"
                    name="name"
                    autoComplete="name"
                    placeholder="Nguyễn Văn A"
                    aria-invalid={!!errors.name}
                    aria-describedby={errors.name ? "name-error" : undefined}
                    className={inputClass(errors.name)}
                  />
                </Field>
                <Field id="email" label="Email" error={errors.email}>
                  <input
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    placeholder="ban@congty.vn"
                    aria-invalid={!!errors.email}
                    aria-describedby={errors.email ? "email-error" : undefined}
                    className={inputClass(errors.email)}
                  />
                </Field>
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                <Field id="phone" label="Số điện thoại" optional error={errors.phone} hint="Để chúng tôi gọi nhanh hơn.">
                  <input
                    id="phone"
                    name="phone"
                    type="tel"
                    autoComplete="tel"
                    placeholder="09xx xxx xxx"
                    aria-invalid={!!errors.phone}
                    aria-describedby={errors.phone ? "phone-error" : "phone-hint"}
                    className={inputClass(errors.phone)}
                  />
                </Field>
                <Field id="company" label="Tên doanh nghiệp" optional>
                  <input
                    id="company"
                    name="company"
                    autoComplete="organization"
                    placeholder="Cửa hàng / công ty của bạn"
                    className={inputClass()}
                  />
                </Field>
              </div>

              {topic !== "other" && (
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field id="employees" label="Số nhân viên" optional error={errors.employees}>
                    <input
                      id="employees"
                      name="employees"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      autoComplete="off"
                      placeholder="Ví dụ: 30"
                      value={employees}
                      onChange={(e) => setEmployees(e.target.value.replace(/\D/g, "").slice(0, 5))}
                      aria-invalid={!!errors.employees}
                      aria-describedby={errors.employees ? "employees-error" : undefined}
                      className={`${inputClass(errors.employees)} tabular-nums`}
                    />
                  </Field>
                  <Field id="plan" label="Gói quan tâm" optional>
                    <select
                      id="plan"
                      name="plan"
                      value={plan}
                      onChange={(e) => setPlan(e.target.value)}
                      className={inputClass()}
                    >
                      {PLAN_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
              )}

              {topic === "demo" && (
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field id="meetingFormat" label="Hình thức gặp Demo" optional>
                    <select
                      id="meetingFormat"
                      name="meetingFormat"
                      defaultValue="Gặp trực tiếp"
                      className={inputClass()}
                    >
                      <option value="Gặp trực tiếp">Gặp trực tiếp tại cửa hàng / văn phòng</option>
                      <option value="Họp online (Google Meet / Zoom)">Họp online (Google Meet / Zoom)</option>
                      <option value="Linh hoạt">Linh hoạt theo sắp xếp</option>
                    </select>
                  </Field>
                  <Field id="preferredTime" label="Thời gian thuận tiện" optional>
                    <input
                      id="preferredTime"
                      name="preferredTime"
                      placeholder="VD: Sáng thứ 3 hoặc chiều 14h–16h"
                      className={inputClass()}
                    />
                  </Field>
                </div>
              )}

              {topic === "quote" && (
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field id="branchCount" label="Số chi nhánh" optional error={errors.branchCount}>
                    <input
                      id="branchCount"
                      name="branchCount"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      autoComplete="off"
                      placeholder="Ví dụ: 3"
                      aria-invalid={!!errors.branchCount}
                      aria-describedby={errors.branchCount ? "branchCount-error" : undefined}
                      className={`${inputClass(errors.branchCount)} tabular-nums`}
                    />
                  </Field>
                  <Field id="billingCycle" label="Chu kỳ thanh toán mong muốn" optional>
                    <select
                      id="billingCycle"
                      name="billingCycle"
                      defaultValue="Theo năm (12 tháng — tiết kiệm nhất)"
                      className={inputClass()}
                    >
                      <option value="Theo tháng">Theo tháng</option>
                      <option value="Theo quý (3 tháng)">Theo quý (3 tháng)</option>
                      <option value="Theo năm (12 tháng — tiết kiệm nhất)">
                        Theo năm (12 tháng — tiết kiệm nhất)
                      </option>
                      <option value="Chưa quyết định">Chưa quyết định</option>
                    </select>
                  </Field>
                </div>
              )}

              {topic === "other" && (
                <Field id="questionCategory" label="Chủ đề câu hỏi" optional>
                  <select
                    id="questionCategory"
                    name="questionCategory"
                    defaultValue="Tính năng sản phẩm"
                    className={inputClass()}
                  >
                    <option value="Tính năng sản phẩm">Tính năng sản phẩm</option>
                    <option value="Chuyển dữ liệu từ Excel">Chuyển dữ liệu từ Excel sang Humora</option>
                    <option value="Bảo mật & phân quyền">Bảo mật &amp; phân quyền</option>
                    <option value="Hợp tác / Đối tác">Hợp tác / Đối tác</option>
                    <option value="Khác">Vấn đề khác</option>
                  </select>
                </Field>
              )}

              <Field
                id="message"
                label={topic === "other" ? "Nội dung câu hỏi" : "Lời nhắn"}
                optional={topic !== "other"}
                error={errors.message}
              >
                <textarea
                  id="message"
                  name="message"
                  rows={4}
                  aria-invalid={!!errors.message}
                  aria-describedby={errors.message ? "message-error" : undefined}
                  placeholder={
                    topic === "demo"
                      ? "Chia sẻ địa chỉ gặp (nếu gặp trực tiếp) hoặc những nghiệp vụ bạn muốn xem kỹ khi demo…"
                      : topic === "quote"
                        ? "Mô tả thêm yêu cầu riêng (nhiều chi nhánh, xuất hoá đơn VAT, hỗ trợ triển khai…)"
                        : topic === "other"
                          ? "Nhập câu hỏi bạn muốn đội ngũ Humora giải đáp…"
                          : "Bạn đang quản lý ca làm thế nào, và muốn Humora giải quyết điều gì?"
                  }
                  className={`${inputClass(errors.message)} resize-y`}
                />
              </Field>

              {/* Ô bẫy bot – ẩn với người dùng */}
              <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
                <label>
                  Website
                  <input name="website" tabIndex={-1} autoComplete="off" />
                </label>
              </div>

              {status === "error" && (
                <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
                  {failMessage}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-3.5 text-base font-semibold text-white shadow-[0_10px_24px_-8px_rgba(37,99,235,0.65)] transition duration-200 hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-70"
              >
                {submitting && (
                  <svg viewBox="0 0 24 24" className="size-5 animate-spin" fill="none" aria-hidden="true">
                    <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.3" strokeWidth="3" />
                    <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
                  </svg>
                )}
                {submitting
                  ? topic === "trial"
                    ? "Đang mở không gian dùng thử…"
                    : "Đang gửi…"
                  : current.submit}
              </button>

              <p className="text-center text-xs leading-relaxed text-slate-500">
                Bằng việc gửi, bạn đồng ý để Humora liên hệ lại về yêu cầu này. Xem{" "}
                <Link href="/privacy" className="font-semibold text-blue-600 underline-offset-2 hover:underline">
                  Chính sách bảo mật
                </Link>
                .
              </p>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}

/* ── Điểm vào: đọc URL, remount khi tham số đổi ───────────── */
export default function ContactSection() {
  const sp = useSearchParams();
  return (
    <ContactBody
      key={sp.toString()}
      initialTopic={parseTopic(sp.get("intent"))}
      initialPlan={parsePlan(sp.get("plan"))}
      initialEmployees={parseEmployees(sp.get("employees"))}
    />
  );
}