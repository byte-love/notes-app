package cn.bytelove.notes.service;

import cn.bytelove.notes.domain.ContentItem;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.fasterxml.jackson.core.JsonProcessingException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Read older, explicitly sectioned exam notes from their original Markdown, before HTML formatting. */
public final class ExamMarkdown {
    private ExamMarkdown() {}
    private static final ObjectMapper PROJECTION = new ObjectMapper()
            .disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES);
    private static final Pattern QUESTION = Pattern.compile("(?m)^#{2,3}\\h+第\\h*(\\d+)\\h*题\\h*[·：:、.．-]?\\h*([^\\r\\n]+)");
    private static final Pattern SECTION = Pattern.compile("(?m)^\\h*(?:#{3,4}\\h+|\\*\\*)?(解题过程|解题步骤|解析|答案|知识点)(?:\\*\\*)?\\h*[：:]?\\h*");
    private static final Pattern STEP = Pattern.compile("(?m)^\\h*\\d+[.、．)]\\h+");
    private static final Pattern FOOTER = Pattern.compile("(?m)^(?:>\\h|---\\h*$|#{1,3}\\h)");
    private record Part(int start, int end, ExamPhoto.Question question) {}

    /** 通用阅读、导出和助手读取仍能取得 Markdown，题目本身只保存在结构化稿中。 */
    public static String project(String title, String sheet) {
        try {
            var document = (ObjectNode) PROJECTION.readTree(sheet);
            document.put("title", title);
            String questions = PROJECTION.treeToValue(document, ExamPhoto.class).markdown();
            String introduction = document.path("legacyNote").asText("");
            return introduction.isBlank() ? questions : introduction + "\n\n" + questions;
        } catch (JsonProcessingException invalid) {
            throw new IllegalStateException("试卷题目无法读取", invalid);
        }
    }

    public static boolean onlyQuestions(String body) {
        var parsed = parts(body);
        if (parsed.isEmpty()) return false;
        int end = 0;
        for (Part part : parsed) {
            if (!body.substring(end, part.start()).isBlank()) return false;
            end = part.end();
        }
        return body.substring(end).isBlank();
    }

    public static String reader(ContentItem item, ObjectMapper mapper) {
        String stored = item.currentStudySheet();
        if (stored == null) return convert(item.getTitle(), item.getBody(), mapper);
        try {
            var sheet = (ObjectNode) mapper.readTree(stored);
            sheet.put("title", item.getTitle());
            for (var question : sheet.path("questions")) {
                if (question instanceof ObjectNode row) {
                    ExamPhoto.resolveChoices(row, sheet.path("title").asText());
                    resolveMissingFigure(row);
                }
            }
            return sheet.toString();
        } catch (JsonProcessingException | IllegalArgumentException invalid) {
            return stored;
        }
    }

    // Older sheets keep missing-image notes as free text. Only resolve the image-specific
    // clauses, leaving independent doubts about numbers, symbols or answers in the review.
    private static final Pattern MISSING_FIGURE = Pattern.compile(
            "(?:未附|未提供|没有提供|缺少|缺失|缺|未上传|未拍到|没有)(?:原题|原卷|原|对应|几何|题目|题)?(?:配图|附图|图形|图片|示意图|图)"
            + "|(?:配图|附图|图形|图片|示意图|原图|题图)(?:未附|未提供|缺失|缺少|未上传|未拍到)");
    public static void resolveMissingFigure(ObjectNode row) {
        String review = row.path("review").asText("");
        if (!row.hasNonNull("figure") || !MISSING_FIGURE.matcher(review).find()) return;
        var remaining = new ArrayList<String>();
        for (String sentence : review.split("(?<=[。；;！!\n])")) {
            if (!MISSING_FIGURE.matcher(sentence).find()) {
                remaining.add(sentence);
                continue;
            }
            for (String clause : sentence.split("[，,]")) {
                if (!MISSING_FIGURE.matcher(clause).find()
                        && !clause.matches(".*(?:原题附有图形|原题有图|按.{0,160}(?:通常情形|情形叙述)|请补.{0,6}图).*")) {
                    remaining.add(clause.strip().replaceFirst("[。；;]?$", "。"));
                }
            }
        }
        String result = String.join("", remaining).strip();
        if (result.isEmpty() && (row.path("answer").asText("").isBlank() || row.path("steps").isEmpty() || row.path("concepts").isEmpty())) {
            result = "题图已补充，请核对尚未补全的解析。";
        }
        row.put("review", result);
    }

    public static String convert(String title, String body, ObjectMapper mapper) {
        List<Part> parts = parts(body);
        if (parts.isEmpty()) return null;
        var exam = new ExamPhoto(2, title, parts.stream().map(Part::question).toList(), null);
        var node = mapper.valueToTree(exam);
        try {
            return mapper.valueToTree(ExamPhoto.parse(node)).toString();
        } catch (IllegalArgumentException invalid) {
            return null;
        }
    }

    public static String revisedBody(String body, ExamPhoto exam, int index) {
        List<Part> parts = parts(body);
        if (parts.size() != exam.questions().size()) return exam.markdown();
        Part part = parts.get(index);
        var q = exam.questions().get(index);
        if (q.equals(part.question())) return body;
        var block = new StringBuilder("## 第 ").append(q.number()).append(" 题　").append(q.topic())
                .append("\n\n").append(q.stemWithOptions()).append("\n\n**解题过程**\n\n");
        for (int i = 0; i < q.steps().size(); i++) block.append(i + 1).append(". ").append(q.steps().get(i)).append('\n');
        block.append("\n**答案**：").append(q.answer()).append("\n\n**知识点**：").append(String.join("、", q.concepts()));
        if (!q.review().isBlank()) block.append("\n\n> 待核原卷　").append(q.review());
        String prefix = body.substring(0, part.start());
        if (!q.answer().equals(part.question().answer())) {
            String oldAnswers = String.join("、", parts.stream().map(p -> p.question().answer()).toList());
            String newAnswers = String.join("、", exam.questions().stream().map(ExamPhoto.Question::answer).toList());
            prefix = prefix.replace("答案依次为 " + oldAnswers + "。", "答案依次为 " + newAnswers + "。");
        }
        return prefix + block + "\n\n" + body.substring(part.end());
    }

    private static List<Part> parts(String body) {
        if (body == null || body.length() > 200000 || body.contains("```") || !body.contains("知识点")) return List.of();
        var headings = QUESTION.matcher(body).results().toList();
        if (headings.isEmpty() || headings.size() > 120) return List.of();
        var parts = new ArrayList<Part>();
        for (int i = 0; i < headings.size(); i++) {
            var h = headings.get(i);
            int end = i + 1 < headings.size() ? headings.get(i + 1).start() : body.length();
            String content = body.substring(h.end(), end);
            var sections = SECTION.matcher(content).results().toList();
            if (sections.size() != 3 || !List.of("解题过程","解题步骤","解析").contains(sections.get(0).group(1))
                    || !sections.get(1).group(1).equals("答案") || !sections.get(2).group(1).equals("知识点")) return List.of();
            var process = sections.get(0);
            var answer = sections.get(1);
            var topics = sections.get(2);
            String concepts = content.substring(topics.end());
            String review = "";
            Matcher footer = FOOTER.matcher(concepts);
            if (footer.find()) {
                int footerStart = footer.start();
                end = h.end() + topics.end() + footerStart;
                if (concepts.startsWith("> 待核原卷　", footerStart)) {
                    int newline = concepts.indexOf('\n', footerStart);
                    if (newline < 0) newline = concepts.length();
                    review = concepts.substring(footerStart + "> 待核原卷　".length(), newline).strip();
                    end = h.end() + topics.end() + newline;
                }
                concepts = concepts.substring(0, footer.start());
            }
            var steps = Arrays.stream(STEP.split(content.substring(process.end(), answer.start()).strip()))
                    .map(String::strip).filter(s -> !s.isEmpty()).toList();
            var tags = Arrays.stream(concepts.strip().split("、")).map(String::strip).filter(s -> !s.isEmpty()).toList();
            parts.add(new Part(h.start(), end, new ExamPhoto.Question(h.group(1), h.group(2).strip(),
                    content.substring(0, process.start()).strip(), steps, content.substring(answer.end(), topics.start()).strip(), tags, review)));
        }
        return parts;
    }
}
