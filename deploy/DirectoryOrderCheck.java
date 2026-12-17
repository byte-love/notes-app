package cn.bytelove.notes.web;

import java.util.List;
import java.util.Map;

/** No database or model. The model may change presentation order or omit notes. */
public class DirectoryOrderCheck {
    public static void main(String[] args) {
        var refs = List.of(Map.of("id","1","noteId","23","title","春游路线"),
                           Map.of("id","2","noteId","41","title","智能体分工"),
                           Map.of("id","3","noteId","17","title","晨跑记录"));
        var expected = List.of("41","23");
        for (String answer : List.of("智能体分工 [2] 春游路线 [1]", "智能体分工，春游路线",
                "参见 [1]–[2]。\n1. **智能体分工** [2]\n2. 春游路线 [1]")) {
            if (!AgentDirectory.displayedIds(answer,refs).equals(expected)) throw new AssertionError("reply order");
        }
        System.out.println("PASS directory display order");
    }
}
