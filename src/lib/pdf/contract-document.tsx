import { Document, Image, Page, Text, View } from "@react-pdf/renderer";

import {
  cancellationFormView,
  noticesAt,
  noticesForPage,
  type LegalNotices,
  type NoticeSection,
  type NoticeStyle,
} from "@/lib/ca-home-improvement";
import { contractBlocks, signatureSection } from "@/lib/contract-layout";
import { bodyProvidesSignatures } from "@/lib/contract-signatures";
import type { ContractorSignature } from "@/lib/contract-signing";
import {
  DocumentFooter,
  Labelled,
  Letterhead,
  RULE,
  sheet,
  type BusinessLetterhead,
} from "@/lib/pdf/letterhead";
import { SIGNATURE_FONT, TEXT_FONT } from "@/lib/pdf/fonts";

/**
 * The contract as the customer signs it.
 *
 * The "Read" button showed the contract as preformatted text in a panel, which
 * is fine for checking a placeholder got filled and no use at all as the thing
 * somebody agrees to. This is the document.
 *
 * The body is the business's own template with this job's details filled in,
 * and it is printed as written. Headings are recognised and set in bold; nothing
 * else is reformatted, reordered or reworded — it is their contract, and the
 * paragraph they argued with their lawyer about has to survive being rendered.
 *
 * The signature block is real space on the page rather than a picture of one, so
 * a printed copy can be signed by hand today and an electronic signature can be
 * placed against the same coordinates later — and it is omitted entirely when
 * the business's own text already ends with somewhere to sign, because two
 * signature blocks on one contract is not a tidiness problem.
 */

export type ContractDocumentData = {
  business: BusinessLetterhead;
  /**
   * An agreement, or a change order adding to one. Only the title differs: a
   * change order is signed exactly the way the agreement was.
   */
  kind?: "agreement" | "change_order";
  reference: string;
  createdLabel: string;
  customer: { name: string; addressLines: string[]; phone: string; email: string };
  job: { number: string; addressLines: string[]; scheduledLabel: string };
  /** The filled template, verbatim. */
  body: string;
  /** Placeholders the job could not supply, named so nobody signs around them. */
  unfilled: string[];
  /** Present once the customer has signed in the app. */
  signature?: ContractSignature;
  /** Present once the business has signed, which it does when it sends the contract. */
  contractorSignature?: ContractorSignature;
  /** California's home improvement notices, frozen with the contract; absent for other contracts. */
  notices?: LegalNotices | null;
  /** What signing fills in on the Notice of Cancellation: blank before then. */
  cancellation?: { transactionDate: string; lastDay: string };
};

/** What a signature line needs, whichever party's it is. */
type SignedLine = Pick<ContractSignature, "method" | "name" | "image" | "signedLabel">;

export type ContractSignature = {
  method: "drawn" | "typed";
  /** The printed name they gave. */
  name: string;
  /** A PNG data URI, for a drawn signature only. */
  image: string;
  /** When they signed, already in the business's timezone. */
  signedLabel: string;
  /**
   * The start of the SHA-256 of the body they signed.
   *
   * Printed on the page so paper and record can be matched: anyone holding a
   * copy can check it against the stored hash, and a copy whose text was edited
   * afterwards stops matching.
   */
  fingerprint: string;
};

// Paragraphs and headings are decided in contract-layout.ts, which the copy on
// the customer's signing page reads too.
function Body({ body }: { body: string }) {
  return (
    <View>
      {contractBlocks(body).map((block, index) => (
        <Text
          key={`block-${index}`}
          style={[
            block.heading ? sheet.bold : {},
            {
              marginTop: block.heading ? 14 : 8,
              fontSize: block.heading ? 11 : 10,
            },
          ]}
        >
          {block.text}
        </Text>
      ))}
    </View>
  );
}

/**
 * The statutory notices, in the type sizes the law asks for: at least
 * 10-point text and 10-point bold headings (B&P 7159(c)(2)), 12-point where a
 * notice says so, 12-point bold for the right to cancel and the payment
 * statements. Kept together with the paragraph that follows a heading.
 */
const NOTICE_STYLE: Record<NoticeStyle, { fontSize: number; bold: boolean }> = {
  heading: { fontSize: 11, bold: true },
  body: { fontSize: 10, bold: false },
  large: { fontSize: 12, bold: false },
  large_bold: { fontSize: 12, bold: true },
};

function Notices({ sections }: { sections: NoticeSection[] }) {
  return (
    <View>
      {sections.map((section) => (
        <View key={section.id} style={{ marginTop: 12 }}>
          {section.paragraphs.map((paragraph, index) => {
            const style = NOTICE_STYLE[paragraph.style];
            return paragraph.text ? (
              <Text
                key={`${section.id}-${index}`}
                minPresenceAhead={paragraph.style === "heading" ? 40 : 0}
                style={[style.bold ? sheet.bold : {}, { fontSize: style.fontSize, marginTop: index === 0 ? 0 : 6 }]}
              >
                {paragraph.text}
              </Text>
            ) : null;
          })}
        </View>
      ))}
    </View>
  );
}

/** A blank on the form, filled when the fact is known. */
function FormBlank({ value, caption }: { value: string; caption: string }) {
  return (
    <View style={{ marginTop: 10 }}>
      <View style={{ minHeight: 16, justifyContent: "flex-end", borderBottomWidth: 1, borderBottomColor: "#0f172a" }}>
        <Text>{value}</Text>
      </View>
      <Text style={[sheet.muted, { fontSize: 8 }]}>{caption}</Text>
    </View>
  );
}

/** One Notice of Cancellation, on a page of its own so it can be torn off (B&P 7159(e)(6)(C)(vi)). */
function CancellationFormPage({
  data,
  copy,
}: {
  data: ContractDocumentData;
  copy: number;
}) {
  const form = data.notices?.cancellationForm;
  if (!form) return null;
  const view = cancellationFormView(form, data.cancellation ?? { transactionDate: "", lastDay: "" });
  return (
    <Page size="LETTER" style={sheet.page}>
      <Text style={[sheet.muted, { fontSize: 8, marginBottom: 6 }]}>
        Copy {copy} of 2 · Job #{data.job.number} · {data.business.name}
      </Text>
      <Text style={[sheet.bold, { fontSize: 14 }]}>{view.caption}</Text>
      <FormBlank value={view.transactionDate} caption="(Date) date of transaction" />
      {view.statement.map((text, index) => (
        <Text key={`statement-${index}`} style={{ marginTop: 8, fontSize: 10 }}>
          {text}
        </Text>
      ))}
      <Text style={{ marginTop: 12, fontSize: 10 }}>{view.instruction}</Text>
      <FormBlank value={view.sellerName} caption="name of seller" />
      <Text style={{ marginTop: 8, fontSize: 10 }}>at</Text>
      <FormBlank value={view.sellerAddress} caption="address of seller's place of business" />
      <Text style={{ marginTop: 8, fontSize: 10 }}>not later than midnight of</Text>
      <FormBlank value={view.lastDay} caption="(Date)" />
      <Text style={{ marginTop: 16, fontSize: 10 }}>{view.signLine}</Text>
      <View style={[sheet.row, { justifyContent: "space-between" }]}>
        <View style={{ width: "40%" }}>
          <FormBlank value="" caption="(Date)" />
        </View>
        <View style={{ width: "52%" }}>
          <FormBlank value="" caption="(Buyer's signature)" />
        </View>
      </View>
    </Page>
  );
}

/**
 * One party's signing column: signature, printed name, date.
 *
 * The three blank spaces above the rules are where a pen goes on a printed copy,
 * and where an electronic signature goes once there is one — the same
 * coordinates either way, which is why this is real space rather than a picture
 * of a form. Unsigned, it is exactly the blank block it always was.
 */
function SignatureLine({
  role,
  name,
  signed,
  printedName,
}: {
  role: string;
  name?: string;
  signed?: SignedLine;
  /** What goes on the printed-name line, when it is more than the name signed. */
  printedName?: string;
}) {
  return (
    <View style={{ width: "46%" }}>
      <View style={{ height: 34, justifyContent: "flex-end" }}>
        {signed?.method === "drawn" && signed.image ? (
          // Sized to the space the pen would use, so it sits on the line
          // rather than floating over the paragraph above.
          //
          // The rule below is written for an HTML <img>. This is react-pdf's
          // Image, which has no alt prop at all; who signed is carried as text
          // on the same page, in the "signed electronically by" line and the
          // printed name beneath.
          // eslint-disable-next-line jsx-a11y/alt-text
          <Image src={signed.image} style={{ height: 32, objectFit: "contain", objectPosition: "left bottom" }} />
        ) : signed?.method === "typed" ? (
          // Tight line height and a lift off the rule: at this size the text
          // box otherwise reaches the bottom of this space, and the rule
          // strikes straight through the name. The text face stands in for
          // any letter the signature face has no glyph for, a Cyrillic or
          // Greek name say, so it is still written rather than garbled.
          <Text
            style={{
              fontFamily: [SIGNATURE_FONT, TEXT_FONT],
              fontSize: 20,
              lineHeight: 1,
              marginBottom: 4,
              color: "#0f172a",
            }}
          >
            {signed.name}
          </Text>
        ) : null}
      </View>
      <View style={{ borderTopWidth: 1, borderTopColor: "#0f172a", paddingTop: 4 }}>
        <Text style={sheet.bold}>{role}</Text>
        {name ? <Text style={sheet.muted}>{name}</Text> : null}
      </View>

      <View style={{ height: 26, justifyContent: "flex-end" }}>
        {signed ? <Text>{printedName || signed.name}</Text> : null}
      </View>
      <View style={{ borderTopWidth: 1, borderTopColor: "#0f172a", paddingTop: 4 }}>
        <Text style={sheet.muted}>Printed name</Text>
      </View>

      <View style={{ height: 26, justifyContent: "flex-end" }}>
        {signed ? <Text>{signed.signedLabel}</Text> : null}
      </View>
      <View style={{ borderTopWidth: 1, borderTopColor: "#0f172a", paddingTop: 4 }}>
        <Text style={sheet.muted}>Date</Text>
      </View>
    </View>
  );
}

export function ContractDocument({ data }: { data: ContractDocumentData }) {
  const { business } = data;
  const ownSignatures = bodyProvidesSignatures(data.body);
  const contractor = data.contractorSignature;
  const section = signatureSection({
    ownSignatures,
    businessName: business.name,
    customer: data.signature,
    contractor,
  });

  return (
    <Document
      title={`${documentWord(data.kind)} ${data.reference} — ${business.name}`}
      author={business.name}
      subject={`${documentWord(data.kind)} for job #${data.job.number}`}
    >
      <Page size="LETTER" style={sheet.page}>
        <Letterhead business={business} title={documentWord(data.kind).toUpperCase()} reference={data.reference} />

        <View style={[sheet.row, { justifyContent: "space-between", marginBottom: 8 }]}>
          <Labelled
            heading="Customer"
            width="46%"
            lines={[
              data.customer.name,
              ...data.customer.addressLines,
              data.customer.phone,
              data.customer.email,
            ]}
          />
          <Labelled
            heading="Job"
            width="46%"
            lines={[
              `Job #${data.job.number}`,
              ...data.job.addressLines,
              data.job.scheduledLabel,
              `Contract date ${data.createdLabel}`,
            ]}
          />
        </View>

        {/*
          Named on the document itself, not just in the app. A contract with
          {{permit_number}} still in it is one somebody signs without noticing,
          and the electrician is the last person who can catch it.
        */}
        {data.unfilled.length > 0 ? (
          <View
            style={{
              marginTop: 14,
              padding: 8,
              borderWidth: 1,
              borderColor: RULE,
              backgroundColor: "#fffbeb",
            }}
          >
            <Text style={sheet.bold}>Not ready to sign — {data.unfilled.length} blank to fill in</Text>
            <Text style={sheet.muted}>{data.unfilled.join(", ")}</Text>
          </View>
        ) : null}

        <Notices sections={noticesForPage(data.notices, "top", data.cancellation?.transactionDate ?? "")} />

        <View style={[sheet.divider, { marginTop: 16 }]} />

        <Body body={data.body} />

        <Notices sections={noticesAt(data.notices, "terms")} />

        {/* Immediately above the owner's signature (B&P 7159(e)(6)(C)(ii)). */}
        <Notices sections={noticesAt(data.notices, "cancel")} />

        {/*
          Unsigned, the block is left out when the business's own text already
          ends with somewhere to sign — two blank places to sign is a customer
          signing in the wrong one.

          Signed by anybody, it always appears. Otherwise a contract whose
          template has its own signing lines would come out of an electronic
          signature looking exactly as unsigned as it went in, while the record
          says it is signed. It is headed as a record of the signing, not a
          second place to sign. contract-layout.ts decides both, for this and
          the copy on the signing page.
        */}
        {section.show ? (
          <View style={{ marginTop: 30 }} wrap={false}>
            <Text style={sheet.sectionHeading}>{section.heading}</Text>
            {section.lines.map((line, index) => (
              <Text
                key={`signed-${index}`}
                style={[sheet.muted, { marginBottom: index === section.lines.length - 1 ? 6 : 2 }]}
              >
                {line}
              </Text>
            ))}
            <View style={[sheet.row, { justifyContent: "space-between", marginTop: 6 }]}>
              <SignatureLine
                role="Customer signature"
                name={data.customer.name}
                signed={data.signature}
              />
              <SignatureLine
                role="Contractor signature"
                name={business.name}
                signed={contractor}
                printedName={contractor?.title ? `${contractor.name}, ${contractor.title}` : undefined}
              />
            </View>
            {data.signature ? (
              <Text style={[sheet.muted, { marginTop: 10, fontSize: 7 }]}>
                Document fingerprint {data.signature.fingerprint}
              </Text>
            ) : null}
          </View>
        ) : null}

        <DocumentFooter business={business} />
      </Page>
      {/* The Notice of Cancellation, completed and in duplicate (B&P 7159(e)(6)(C)(vi)). */}
      <CancellationFormPage data={data} copy={1} />
      <CancellationFormPage data={data} copy={2} />
    </Document>
  );
}

/** What the document calls itself: "Contract", or "Change order". */
export function documentWord(kind: ContractDocumentData["kind"]): string {
  return kind === "change_order" ? "Change order" : "Contract";
}

export function contractFileName(
  reference: string,
  businessName: string,
  kind: ContractDocumentData["kind"] = "agreement",
): string {
  const slug = businessName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const safe = reference.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const word = kind === "change_order" ? "change-order" : "contract";
  return `${word}-${safe || "draft"}${slug ? `-${slug}` : ""}.pdf`;
}
