package com.danang.motorescue.web;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.ConstraintViolationException;
import java.sql.SQLException;
import java.time.Instant;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.ConcurrencyFailureException;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.TransientDataAccessResourceException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.transaction.CannotCreateTransactionException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingRequestHeaderException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

@RestControllerAdvice
public class GlobalExceptionHandler {
    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);
    private static final Set<String> CONFLICT_SQL_STATES = Set.of("23505", "23514", "23503", "40001", "40P01");

    public record ErrorResponse(Instant timestamp, int status, String code, String message, String path) {}

    @ExceptionHandler(ApiException.class)
    ResponseEntity<ErrorResponse> api(ApiException ex, HttpServletRequest request) {
        return response(ex.status(), ex.code(), ex.getMessage(), request);
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    ResponseEntity<ErrorResponse> validation(MethodArgumentNotValidException ex, HttpServletRequest request) {
        String message = ex.getBindingResult().getFieldErrors().stream()
                .findFirst()
                .map(error -> error.getField() + ": " + error.getDefaultMessage())
                .orElse("Dữ liệu gửi lên không hợp lệ.");
        return response(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", message, request);
    }

    @ExceptionHandler({HttpMessageNotReadableException.class, MethodArgumentTypeMismatchException.class,
            MissingServletRequestParameterException.class, MissingRequestHeaderException.class,
            ConstraintViolationException.class})
    ResponseEntity<ErrorResponse> badRequest(Exception ex, HttpServletRequest request) {
        return response(HttpStatus.BAD_REQUEST, "VALIDATION_ERROR", "Dữ liệu hoặc tham số gửi lên không hợp lệ.", request);
    }

    @ExceptionHandler({DataIntegrityViolationException.class, ConcurrencyFailureException.class})
    ResponseEntity<ErrorResponse> databaseConflict(DataAccessException ex, HttpServletRequest request) {
        if (isMissingCustomerPhone(ex)) {
            return response(HttpStatus.UNPROCESSABLE_ENTITY, "CUSTOMER_CONTACT_PHONE_REQUIRED",
                    "Hãy bổ sung số điện thoại liên hệ trước khi gọi cứu hộ.", request);
        }
        log.error("Database conflict on {}", request.getRequestURI(), ex);
        return response(HttpStatus.CONFLICT, "DATABASE_CONFLICT", "Dữ liệu đã thay đổi. Vui lòng tải lại.", request);
    }

    @ExceptionHandler(DataAccessException.class)
    ResponseEntity<ErrorResponse> database(DataAccessException ex, HttpServletRequest request) {
        if (isMissingCustomerPhone(ex)) {
            return response(HttpStatus.UNPROCESSABLE_ENTITY, "CUSTOMER_CONTACT_PHONE_REQUIRED",
                    "Hãy bổ sung số điện thoại liên hệ trước khi gọi cứu hộ.", request);
        }
        if (isSqlConflict(ex)) {
            log.error("Database conflict on {}", request.getRequestURI(), ex);
            return response(HttpStatus.CONFLICT, "DATABASE_CONFLICT", "Dữ liệu đã thay đổi. Vui lòng tải lại.", request);
        }
        log.error("Database error on {}", request.getRequestURI(), ex);
        return response(HttpStatus.INTERNAL_SERVER_ERROR, "INTERNAL_ERROR", "Máy chủ gặp lỗi không mong muốn.", request);
    }

    @ExceptionHandler({DataAccessResourceFailureException.class, TransientDataAccessResourceException.class,
            CannotCreateTransactionException.class})
    ResponseEntity<ErrorResponse> databaseUnavailable(Exception ex, HttpServletRequest request) {
        log.error("Database unavailable on {}", request.getRequestURI(), ex);
        return response(HttpStatus.SERVICE_UNAVAILABLE, "DATABASE_UNAVAILABLE",
                "Máy chủ dữ liệu đang tạm thời không sẵn sàng. Vui lòng thử lại sau.", request);
    }

    @ExceptionHandler(Exception.class)
    ResponseEntity<ErrorResponse> unexpected(Exception ex, HttpServletRequest request) {
        log.error("Unhandled API error on {}", request.getRequestURI(), ex);
        return response(HttpStatus.INTERNAL_SERVER_ERROR, "INTERNAL_ERROR", "Máy chủ gặp lỗi không mong muốn.", request);
    }

    private static boolean isMissingCustomerPhone(DataAccessException ex) {
        String message = ex.getMostSpecificCause().getMessage();
        return message != null && message.contains("CUSTOMER_CONTACT_PHONE_REQUIRED");
    }

    private static boolean isSqlConflict(Throwable ex) {
        Throwable cursor = ex;
        while (cursor != null) {
            if (cursor instanceof SQLException sqlEx && sqlEx.getSQLState() != null
                    && CONFLICT_SQL_STATES.contains(sqlEx.getSQLState())) {
                return true;
            }
            cursor = cursor.getCause();
        }
        return false;
    }

    private ResponseEntity<ErrorResponse> response(
            HttpStatus status, String code, String message, HttpServletRequest request) {
        return ResponseEntity.status(status).body(new ErrorResponse(
                Instant.now(), status.value(), code, message, request.getRequestURI()));
    }
}
