package com.pxl;

import static spark.Spark.*;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.apache.poi.sl.usermodel.PictureData.PictureType;
import org.apache.poi.xslf.usermodel.*;
import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Dimension;
import java.awt.Rectangle;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.util.Base64;
import java.security.MessageDigest;
import java.nio.charset.StandardCharsets;

public final class Main {
  private static final ObjectMapper MAPPER = new ObjectMapper();
  private static final String PPTX = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

  private static boolean authorized(String supplied, String expected) {
    if (supplied == null || expected == null || expected.isBlank()) return false;
    return MessageDigest.isEqual(supplied.getBytes(StandardCharsets.UTF_8),
        ("Bearer " + expected).getBytes(StandardCharsets.UTF_8));
  }

  private static Color color(String value, String fallback) {
    String hex = value == null || !value.matches("^#[0-9A-Fa-f]{6}$") ? fallback : value;
    return new Color(Integer.parseInt(hex.substring(1, 3), 16),
        Integer.parseInt(hex.substring(3, 5), 16), Integer.parseInt(hex.substring(5, 7), 16));
  }

  private static String text(JsonNode node, String key, String fallback) {
    JsonNode value = node.get(key);
    return value == null || value.isNull() ? fallback : value.asText(fallback);
  }

  public static void main(String[] args) {
    port(Integer.parseInt(System.getenv().getOrDefault("PORT", "8080")));
    maxRequestSize(5 * 1024 * 1024);
    String token = System.getenv("JAVA_API_TOKEN");
    get("/health", (req, res) -> {
      res.type("application/json");
      return "{\"status\":\"ok\",\"service\":\"pxl-java\"}";
    });

    post("/v1/presentations/pptx", (req, res) -> {
      if (!authorized(req.headers("Authorization"), token)) halt(401, "Unauthorized");
      final JsonNode root;
      try { root = MAPPER.readTree(req.body()); }
      catch (Exception ex) { halt(400, "Invalid JSON payload"); return ""; }
      JsonNode slides = root == null ? null : root.get("slides");
      if (slides == null || !slides.isArray() || slides.isEmpty() || slides.size() > 40)
        halt(400, "Deck must contain 1–40 slides");

      try (XMLSlideShow ppt = new XMLSlideShow(); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
        ppt.setPageSize(new Dimension(1280, 720));
        int page = 0;
        for (JsonNode data : slides) {
          page++;
          XSLFSlide slide = ppt.createSlide();
          slide.getBackground().setFillColor(color(text(data, "backgroundColor", "#FFFFFF"), "#FFFFFF"));

          String imageData = text(data, "imageData", "");
          if (!imageData.isBlank()) {
            int comma = imageData.indexOf(',');
            if (comma < 0) halt(400, "Slide " + page + " has invalid image data");
            byte[] imageBytes;
            try { imageBytes = Base64.getDecoder().decode(imageData.substring(comma + 1)); }
            catch (IllegalArgumentException ex) { halt(400, "Slide " + page + " has invalid base64 image data"); return ""; }
            if (imageBytes.length > 20 * 1024 * 1024) halt(413, "Slide image exceeds 20 MB");
            BufferedImage image = ImageIO.read(new ByteArrayInputStream(imageBytes));
            if (image == null || image.getWidth() * (long) image.getHeight() > 40_000_000L)
              halt(400, "Slide " + page + " image is invalid or too large");
            PictureType type = imageData.startsWith("data:image/jpeg") || imageData.startsWith("data:image/jpg")
                ? PictureType.JPEG : PictureType.PNG;
            XSLFPictureData pictureData = ppt.addPicture(imageBytes, type);
            XSLFPictureShape picture = slide.createPicture(pictureData);
            double scale = Math.min(1280.0 / image.getWidth(), 720.0 / image.getHeight());
            int width = (int) Math.round(image.getWidth() * scale);
            int height = (int) Math.round(image.getHeight() * scale);
            picture.setAnchor(new Rectangle((1280 - width) / 2, (720 - height) / 2, width, height));
          }

          XSLFTextBox title = slide.createTextBox();
          title.setAnchor(new Rectangle(65, 55, 1120, 110));
          XSLFTextRun titleRun = title.addNewTextParagraph().addNewTextRun();
          titleRun.setText(text(data, "title", ""));
          titleRun.setFontSize(Math.max(8, Math.min(96, data.path("fontSize").asDouble(30))));
          titleRun.setBold(data.path("bold").asBoolean(true));
          titleRun.setFontColor(color(text(data, "fontColor", "#1C233A"), "#1C233A"));
          titleRun.setFontFamily(text(data, "fontFamily", "Arial"));

          String bodyText = text(data, "text", "");
          if (!bodyText.isBlank()) {
            XSLFTextBox body = slide.createTextBox();
            body.setAnchor(new Rectangle(75, 540, 1100, 90));
            XSLFTextRun bodyRun = body.addNewTextParagraph().addNewTextRun();
            bodyRun.setText(bodyText);
            bodyRun.setFontFamily(text(data, "fontFamily", "Arial"));
            bodyRun.setFontColor(color(text(data, "fontColor", "#1C233A"), "#1C233A"));
          }

          XSLFTextBox number = slide.createTextBox();
          number.setAnchor(new Rectangle(1180, 670, 50, 25));
          number.addNewTextParagraph().addNewTextRun().setText(Integer.toString(page));
        }
        ppt.write(output);
        res.type(PPTX);
        res.header("Content-Disposition", "attachment; filename=pxl-java-presentation.pptx");
        res.header("Cache-Control", "no-store");
        res.raw().getOutputStream().write(output.toByteArray());
        res.raw().getOutputStream().flush();
        return res.raw();
      } catch (Exception ex) {
        res.status(422);
        res.type("application/json");
        return MAPPER.writeValueAsString(java.util.Map.of("error", "PPTX generation failed", "detail", ex.getMessage() == null ? "Unknown error" : ex.getMessage()));
      }
    });
  }
}
