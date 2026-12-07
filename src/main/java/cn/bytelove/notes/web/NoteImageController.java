package cn.bytelove.notes.web;

import cn.bytelove.notes.service.NoteImages;
import cn.bytelove.notes.service.ViewerService;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class NoteImageController {
    private final NoteImages images;
    private final ViewerService viewers;

    public NoteImageController(NoteImages images, ViewerService viewers) {
        this.images = images;
        this.viewers = viewers;
    }

    @GetMapping("/media/notes/{name}")
    public ResponseEntity<Resource> read(@PathVariable String name, Authentication auth) {
        var image = images.read(name, viewers.current(auth).userId());
        if (image == null) return ResponseEntity.status(HttpStatus.NOT_FOUND).cacheControl(CacheControl.noStore()).build();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).contentType(image.type()).body(image.data());
    }
}
