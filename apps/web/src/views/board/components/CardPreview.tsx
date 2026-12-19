import type { BoardCard } from "../types";
import type { BoardDetail } from "~/utils/boardCache";
import Card from "./Card";

interface CardPreviewProps {
  card: BoardCard;
  cardPrefix: string;
  customFields: BoardDetail["customFields"];
}

export default function CardPreview({
  card,
  cardPrefix,
  customFields,
}: CardPreviewProps) {
  return (
    <Card
      title={card.title}
      ticketNumber={
        card.cardNumber != null ? `${cardPrefix}-${card.cardNumber}` : null
      }
      labels={card.labels}
      members={card.members}
      summary={card.summary}
      checklists={card.checklists}
      description={card.description ?? null}
      comments={card.comments}
      attachments={card.attachments}
      dueDate={card.dueDate ?? null}
      customFields={customFields}
      customFieldValues={card.customFieldValues}
    />
  );
}
